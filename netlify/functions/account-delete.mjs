// POST /.netlify/functions/account-delete (Authorization: Bearer <Firebase ID token>)
// Suppression complète du compte utilisateur et de ses données Firestore après ré-authentification récente (< 5 min).
import { json, originAllowed, bearerToken } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';

async function deleteCollectionDocs(colRef, batchSize = 200) {
  for (;;) {
    const snap = await colRef.limit(batchSize).get();
    if (snap.empty) break;
    const batch = colRef.firestore.batch();
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < batchSize) break;
  }
}

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });

  try {
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    const { auth, db } = adminServices(env);
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded.auth_time || nowSec - decoded.auth_time > 300) {
      return json(401, { error: 'Ré-authentification récente requise avant la suppression du compte.' });
    }

    const uid = decoded.uid;
    const userRef = db.collection('users').doc(uid);

    // 1. Sous-collections utilisateur
    await deleteCollectionDocs(userRef.collection('games'));
    await deleteCollectionDocs(userRef.collection('learningProgress'));
    await deleteCollectionDocs(userRef.collection('puzzleProgress'));

    // 2. Support thread et messages
    const threadRef = db.collection('supportThreads').doc(uid);
    await deleteCollectionDocs(threadRef.collection('messages'));
    await threadRef.delete().catch(() => {});

    // 3. Limites de taux et paiements en attente liés au compte
    await db.collection('checkoutRateLimits').doc(uid).delete().catch(() => {});
    const pendingSnap = await db.collection('maketouPendingPayments').where('userId', '==', uid).get().catch(() => null);
    if (pendingSnap && !pendingSnap.empty) {
      const batch = db.batch();
      pendingSnap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }

    // 4. Document utilisateur & compte Firebase Auth
    await userRef.delete().catch(() => {});
    await auth.deleteUser(uid);

    return json(200, { ok: true, deleted: true });
  } catch (error) {
    if (error instanceof ConfigError) return json(503, { error: error.message });
    console.error('account-delete :', error.message);
    return json(500, { error: 'Impossible de supprimer le compte pour le moment.' });
  }
};
