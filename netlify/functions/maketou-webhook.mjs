// POST /.netlify/functions/maketou-webhook?token=...   (appelé par Maketou)
// Défense en profondeur : (1) jeton secret dans l'URL, (2) signature Ed25519 X-Cart-Signature,
// (3) relecture du panier chez Maketou avec la clé API (source de vérité), (4) transaction idempotente.
import { timingSafeEqual } from 'node:crypto';
import { json, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { fetchCart, getSigningKey, isCartId, settleCart, verifyCartSignature } from '../lib/maketou.mjs';
import { notifyPaymentOutcome } from '../lib/mailer.mjs';

const safeEqual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!env.MAKETOU_API_KEY || !env.MAKETOU_WEBHOOK_TOKEN) return json(503, { error: 'Fournisseur de paiement non configuré.' });

  const token = new URL(req.url).searchParams.get('token') || '';
  if (!safeEqual(env.MAKETOU_WEBHOOK_TOKEN, token)) return json(401, { error: 'Webhook non autorisé.' });

  let body;
  try { body = JSON.parse(await req.text()); } catch { return json(400, { error: 'JSON invalide.' }); }

  try {
    const key = await getSigningKey(env);
    if (!verifyCartSignature(body, req.headers.get('x-cart-signature'), key)) {
      return json(401, { error: 'Signature invalide.' });
    }
  } catch (e) {
    console.error('Clé de signature indisponible :', e.message);
    return json(503, { error: 'Vérification de signature impossible pour le moment.' }); // Maketou réessaie
  }

  const cartId = String(body.id || '');
  if (!isCartId(cartId)) return json(400, { error: 'Identifiant de panier invalide.' });

  try {
    const { db, auth } = adminServices(env);
    let cart;
    try { cart = await fetchCart(cartId, env); }
    catch (e) {
      if (e.code === 'CART_NOT_FOUND') return json(404, { error: 'Panier inconnu chez Maketou.' });
      return json(502, { error: 'Vérification auprès de Maketou impossible.' }); // non-2xx => Maketou réessaie
    }
    const { outcome } = await settleCart({ db, cartId, cart, env });
    const mailOk = await notifyPaymentOutcome({ db, auth, cartId, outcome, env, base: siteBase(env, req) });
    if (mailOk === false) return json(503, { error: 'Paiement traité, mais la notification e-mail doit être retentée.' });
    if (outcome === 'unknown') return json(404, { error: 'Paiement inconnu.' });      // non-2xx => nouvel essai (course possible avec la création)
    if (outcome === 'mismatch') { console.error('Métadonnées du panier incohérentes :', cartId); return json(403, { error: 'Métadonnées incohérentes.' }); }
    return json(outcome === 'pending' ? 202 : 200, { received: true, outcome });
  } catch (e) {
    if (e instanceof ConfigError) { console.error(e.message); return json(503, { error: 'Configuration serveur incomplète.' }); }
    console.error('maketou-webhook :', e.message);
    return json(500, { error: 'Traitement du webhook impossible.' });
  }
};
