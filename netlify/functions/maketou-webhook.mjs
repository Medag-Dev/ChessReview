// POST /.netlify/functions/maketou-webhook?token=...   (appelé par Maketou)
// Défense en profondeur : (1) jeton secret dans l'URL, (2) signature Ed25519 X-Cart-Signature,
// (3) relecture du panier chez Maketou avec la clé API (source de vérité), (4) transaction idempotente.
import { timingSafeEqual } from 'node:crypto';
import { json, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { fetchCart, getSigningKey, isCartId, settleCart, verifyCartSignature } from '../lib/maketou.mjs';
import { sendEmail } from '../lib/sendpulse.mjs';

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
    const { db } = adminServices(env);
    let cart;
    try { cart = await fetchCart(cartId, env); }
    catch (e) {
      if (e.code === 'CART_NOT_FOUND') return json(404, { error: 'Panier inconnu chez Maketou.' });
      return json(502, { error: 'Vérification auprès de Maketou impossible.' }); // non-2xx => Maketou réessaie
    }
    const pendingEmailSnap = await db.collection('maketouPendingPayments').doc(cartId).get();
    const pendingEmail = pendingEmailSnap.exists ? pendingEmailSnap.data() : null;
    const { outcome } = await settleCart({ db, cartId, cart, env });
    if (outcome === 'payment_failed' && pendingEmail?.email && env.SENDPULSE_FROM_EMAIL && (env.SENDPULSE_API_KEY || (env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET))) {
      const name = pendingEmail.email.split('@')[0];
      try { await sendEmail({to:pendingEmail.email,name,subject:'Paiement ChessReview non abouti',templateData:{name,title:'Ton paiement n’a pas abouti',intro:'Le prestataire nous indique que le paiement de ton abonnement a échoué. Tu peux réessayer depuis ton espace ChessReview.',cta:'Réessayer le paiement',url:`${siteBase(env, req)}/#settings`,lang:'fr'},text:'Le paiement de ton abonnement a échoué. Réessaie depuis ChessReview.'},env); }
      catch (mailError) { console.error('SendPulse payment-failed email failed:',mailError.message); }
    }
    if (outcome === 'activated' && pendingEmail?.email && env.SENDPULSE_FROM_EMAIL && (env.SENDPULSE_API_KEY || (env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET))) {
      const userSnap = await db.collection('users').doc(pendingEmail.userId).get();
      const profile = userSnap.exists ? userSnap.data() : {};
      const lang = profile.settings?.lang === 'en' ? 'en' : 'fr';
      const name = profile.displayName || pendingEmail.email.split('@')[0];
      const content = lang === 'en' ? {subject:'Your ChessReview subscription is active',title:'Welcome to your new plan',intro:`Your ${pendingEmail.plan} subscription payment has been confirmed. Your access is now active.`,cta:'Open ChessReview'} : {subject:'Ton abonnement ChessReview est activé',title:'Ton abonnement est confirmé',intro:`Le paiement de ton abonnement ${pendingEmail.plan} a été confirmé. Ton accès est maintenant actif.`,cta:'Ouvrir ChessReview'};
      try { await sendEmail({to:pendingEmail.email,name,subject:content.subject,templateData:{name,title:content.title,intro:content.intro,cta:content.cta,url:`${siteBase(env, req)}/#settings`,theme:profile.theme||'dark',boardStyle:profile.settings?.boardStyle||'green',lang},text:content.intro},env); }
      catch (mailError) { console.error('SendPulse subscription email failed:',mailError.message); }
    }
    if (outcome === 'unknown') return json(404, { error: 'Paiement inconnu.' });      // non-2xx => nouvel essai (course possible avec la création)
    if (outcome === 'mismatch') { console.error('Métadonnées du panier incohérentes :', cartId); return json(403, { error: 'Métadonnées incohérentes.' }); }
    return json(outcome === 'pending' ? 202 : 200, { received: true, outcome });
  } catch (e) {
    if (e instanceof ConfigError) { console.error(e.message); return json(503, { error: 'Configuration serveur incomplète.' }); }
    console.error('maketou-webhook :', e.message);
    return json(500, { error: 'Traitement du webhook impossible.' });
  }
};
