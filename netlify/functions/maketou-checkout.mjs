// POST /.netlify/functions/maketou-checkout   (Authorization: Bearer <Firebase ID token>)
// Crée un panier Maketou côté serveur et renvoie la vraie redirectUrl. Le prix et le produit ne viennent
// JAMAIS du navigateur : seul "plan" (basic|premium) est accepté, l'identifiant produit vient de l'environnement.
import { FieldValue } from 'firebase-admin/firestore';
import { json, originAllowed, bearerToken, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { MAKETOU_BASE } from '../lib/maketou.mjs';

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });

  const siteUrl = siteBase(env, req);
  const missing = ['MAKETOU_API_KEY', 'MAKETOU_WEBHOOK_TOKEN', 'FIREBASE_SERVICE_ACCOUNT_JSON'].filter(k => !env[k]);
  if (!/^https:\/\//i.test(siteUrl)) missing.unshift('SITE_URL (https://…)');
  if (missing.length) {
    console.error('Variables manquantes :', missing.join(', '));
    return json(503, { error: 'Le paiement n’est pas encore configuré sur le serveur.', missing });
  }

  try {
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    const { auth, db } = adminServices(env);
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée. Reconnecte-toi.' }); }
    if (!decoded.uid || !decoded.email) return json(401, { error: 'Compte ChessReview invalide.' });

    const body = await req.json().catch(() => ({}));
    const plan = body.plan;
    if (!['basic', 'premium'].includes(plan)) return json(400, { error: 'Offre invalide.' });
    const period = body.period === 'annual' ? 'annual' : 'monthly';
    const paymentMethod = ['card', 'mobile_money', 'crypto'].includes(body.paymentMethod) ? body.paymentMethod : 'card';
    const currency = String(env.MAKETOU_CURRENCY || 'USD').toUpperCase().slice(0, 3);
    const firstName = String(body.firstName || '').trim().slice(0, 60);
    const lastName = String(body.lastName || '').trim().slice(0, 60);
    if (!firstName || !lastName) return json(400, { error: 'Prénom et nom obligatoires.' });

    const productDocumentId = period === 'annual'
      ? (plan === 'basic' ? env.MAKETOU_BASIC_ANNUAL_PRODUCT_ID : env.MAKETOU_PREMIUM_ANNUAL_PRODUCT_ID)
      : (plan === 'basic' ? env.MAKETOU_BASIC_PRODUCT_ID : env.MAKETOU_PREMIUM_PRODUCT_ID);
    if (!productDocumentId) return json(503, { error: `Identifiant du produit ${plan} (${period}) manquant dans les variables Netlify.` });

    // 5 tentatives / 10 min / compte.
    const rateRef = db.collection('checkoutRateLimits').doc(decoded.uid);
    try {
      await db.runTransaction(async tx => {
        const snap = await tx.get(rateRef);
        const now = Date.now(); const cur = snap.exists ? snap.data() : {};
        const start = Number(cur.windowStartedAt || 0);
        const count = start && now - start < 600000 ? Number(cur.count || 0) : 0;
        if (count >= 5) throw new Error('RATE_LIMIT');
        tx.set(rateRef, { windowStartedAt: count ? start : now, count: count + 1, updatedAt: FieldValue.serverTimestamp() });
      });
    } catch (e) { if (e.message === 'RATE_LIMIT') return json(429, { error: 'Trop de tentatives. Réessaie dans quelques minutes.' }); throw e; }

    let upstream;
    try {
      upstream = await fetch(`${MAKETOU_BASE}/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.MAKETOU_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          productDocumentId, email: decoded.email, firstName, lastName,
          redirectURL: `${siteUrl}/?payment=return`,
          webhookUrl: `${siteUrl}/.netlify/functions/maketou-webhook?token=${encodeURIComponent(env.MAKETOU_WEBHOOK_TOKEN)}`,
          meta: { userId: decoded.uid, plan, period, app: 'ChessReview', currency, paymentMethod }
        })
      });
    } catch (e) {
      console.error('Maketou injoignable :', e.message);
      return json(502, { error: 'Maketou est injoignable pour le moment. Réessaie dans un instant.' });
    }
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !data.redirectUrl || !data.cart?.id) {
      console.error('Checkout Maketou refusé :', upstream.status, JSON.stringify(data).slice(0, 400), 'produit:', productDocumentId);
      if (upstream.status === 429) return json(503, { error: 'Maketou est surchargé. Réessaie dans un instant.' });
      const why = { 401: 'Clé API Maketou invalide (MAKETOU_API_KEY).', 400: `Produit refusé par Maketou (${plan} ${period}) : vérifie l’identifiant public du produit et qu’il est publié.`, 422: 'Maketou a refusé les données envoyées.' }[upstream.status] || `Maketou a répondu ${upstream.status}.`;
      return json(502, { error: `${why} [${data?.code || 'ERREUR'}${data?.message ? ' : ' + String(data.message).slice(0, 120) : ''}]` });
    }
    const paymentUrl = new URL(data.redirectUrl);
    if (paymentUrl.protocol !== 'https:') return json(502, { error: 'Maketou a retourné une adresse de paiement non sécurisée.' });

    await db.collection('maketouPendingPayments').doc(data.cart.id).set({
      userId: decoded.uid, email: decoded.email, plan, period, productDocumentId,
      currency, paymentMethod, status: 'pending', createdAt: FieldValue.serverTimestamp()
    });
    return json(200, { redirectUrl: paymentUrl.href, cartId: data.cart.id });
  } catch (error) {
    if (error instanceof ConfigError) { console.error(error.message); return json(503, { error: 'Le paiement n’est pas encore configuré sur le serveur.' }); }
    console.error('maketou-checkout :', error.message);
    return json(500, { error: 'Impossible de préparer le paiement. Réessaie plus tard.' });
  }
};
