// POST /.netlify/functions/maketou-verify   (Authorization: Bearer <Firebase ID token>)
// Repli quand le webhook est en retard : relit chez Maketou les paniers EN ATTENTE du compte connecté
// et active l'abonnement uniquement si le statut réel est "completed". Ne fait confiance à rien venant du navigateur.
import { json, originAllowed, bearerToken, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { fetchCart, settleCart } from '../lib/maketou.mjs';
import { notifyPaymentOutcome } from '../lib/mailer.mjs';

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });
  if (!env.MAKETOU_API_KEY || !env.FIREBASE_SERVICE_ACCOUNT_JSON) return json(503, { error: 'Le paiement n’est pas encore configuré sur le serveur.' });

  try {
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    const { auth, db } = adminServices(env);
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée. Reconnecte-toi.' }); }

    const snap = await db.collection('maketouPendingPayments').where('userId', '==', decoded.uid).get();
    const open = snap.docs
      .filter(d => ['pending', 'payment_failed'].includes(d.data().status))
      .sort((a, b) => (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0))
      .slice(0, 3);

    const results = [];
    for (const d of open) {
      try {
        const cart = await fetchCart(d.id, env);
        const settled = await settleCart({ db, cartId: d.id, cart, env });
        const mailOk = await notifyPaymentOutcome({ db, auth, cartId: d.id, outcome: settled.outcome, env, base: siteBase(env, req) });
        results.push({ cartId: d.id, status: cart.status, ...settled, emailRetryNeeded: mailOk === false });
      } catch (e) { results.push({ cartId: d.id, error: e.code || 'ERROR' }); }
    }
    const activated = results.some(r => r.outcome === 'activated' || r.outcome === 'already_processed');
    const rateLimited = results.some(r => r.error === 'RATE_LIMITED');
    return json(rateLimited ? 429 : 200, { checked: results.length, activated, results: results.map(({ cartId, ...r }) => r) });
  } catch (e) {
    if (e instanceof ConfigError) { console.error(e.message); return json(503, { error: 'Configuration serveur incomplète.' }); }
    console.error('maketou-verify :', e.message);
    return json(500, { error: 'Vérification impossible pour le moment.' });
  }
};
