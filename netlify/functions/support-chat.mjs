// POST /.netlify/functions/support-chat  (Authorization: Bearer <Firebase ID token>, réservé à ADMIN_EMAILS)
// Boîte de réception unique de l'administrateur : liste des conversations, lecture d'un fil, réponse au joueur.
// Les joueurs écrivent et lisent leur propre fil via Firestore (règles supportThreads/{uid}) ; seules les
// réponses admin passent par cette fonction, qui vérifie le jeton et l'adresse administrateur côté serveur.
import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed, isAdminEmail } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';

const iso = v => { try { const ms = v?.toMillis ? v.toMillis() : (typeof v === 'number' ? v : Date.parse(v)); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; } catch { return null; } };
const clipText = (v, n) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n);

function publicThread(uid, d = {}) {
  return {
    uid, subject: d.subject || 'Conversation', category: d.category || 'general', userName: d.userName || 'Joueur', userEmail: d.userEmail || '',
    lastMessage: d.lastMessage || '', lastSender: d.lastSender || 'user', adminUnread: Number(d.adminUnread) || 0, userUnread: Number(d.userUnread) || 0,
    createdAt: iso(d.createdAt), updatedAt: iso(d.updatedAt), userReadAt: iso(d.userReadAt), adminReadAt: iso(d.adminReadAt)
  };
}
function publicMessage(id, d = {}) {
  return { id, sender: d.sender === 'admin' ? 'admin' : 'user', text: String(d.text || ''), createdAt: iso(d.createdAt), adminName: d.adminName || '' };
}

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices(env);
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    let decoded; try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    if (!isAdminEmail(decoded.email, env)) return json(403, { error: 'Accès administrateur refusé.' });

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'list') {
      const snap = await db.collection('supportThreads').orderBy('updatedAt', 'desc').limit(150).get();
      return json(200, { threads: snap.docs.map(d => publicThread(d.id, d.data())) });
    }

    const uid = String(body.uid || '');
    if (!uid || uid.length > 128 || /[\/\s]/.test(uid)) return json(400, { error: 'Identifiant de conversation invalide.' });
    const threadRef = db.collection('supportThreads').doc(uid);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) return json(404, { error: 'Conversation introuvable.' });

    if (action === 'thread') {
      const msgs = await threadRef.collection('messages').orderBy('createdAt', 'asc').limit(400).get();
      // Marque la conversation comme lue côté administrateur (sans toucher aux messages).
      await threadRef.set({ adminUnread: 0, adminReadAt: FieldValue.serverTimestamp() }, { merge: true });
      return json(200, { thread: publicThread(uid, threadSnap.data()), messages: msgs.docs.map(d => publicMessage(d.id, d.data())) });
    }

    if (action === 'reply') {
      const text = clipText(body.text, 4000);
      if (text.length < 1) return json(400, { error: 'Écris une réponse avant de l’envoyer.' });
      const msgRef = threadRef.collection('messages').doc();
      await msgRef.set({ sender: 'admin', text, createdAt: FieldValue.serverTimestamp(), adminName: decoded.name || decoded.email || 'Administration', adminUid: decoded.uid });
      await threadRef.set({
        lastMessage: text.slice(0, 180), lastSender: 'admin', updatedAt: FieldValue.serverTimestamp(),
        userUnread: FieldValue.increment(1), adminUnread: 0, adminReadAt: FieldValue.serverTimestamp()
      }, { merge: true });
      return json(200, { ok: true, messageId: msgRef.id });
    }

    return json(400, { error: 'Action inconnue.' });
  } catch (e) {
    if (e instanceof ConfigError) return json(503, { error: e.message });
    console.error('support-chat', e);
    return json(500, { error: 'Messagerie momentanément indisponible.' });
  }
};
