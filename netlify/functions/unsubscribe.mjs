import { timingSafeEqual, createHmac } from 'node:crypto';
import { adminServices } from '../lib/firebase.mjs';

const page = (status, title, body) => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font:16px Arial,sans-serif;background:#eaf0e5;margin:0;padding:48px 16px;color:#16231a"><main style="max-width:560px;margin:auto;background:#fff;padding:36px;border-radius:20px;border:1px solid #d9e4d2"><h1 style="margin:0 0 14px;font-size:26px">${title}</h1>${body}</main></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

// GET  : page de confirmation (évite qu'un antivirus / lecteur de liens désinscrive quelqu'un par erreur)
// POST : désinscription (bouton de la page, ou « un clic » RFC 8058 envoyé par Gmail / Yahoo)
export default async req => {
  if (!['GET', 'POST'].includes(req.method)) return new Response('Méthode non autorisée.', { status: 405 });
  const url = new URL(req.url), uid = url.searchParams.get('uid') || '', token = url.searchParams.get('token') || '';
  const secret = process.env.MARKETING_UNSUBSCRIBE_SECRET || '';
  if (!secret || !uid || !token) return page(400, 'Lien invalide', '<p>Ce lien de désinscription est incomplet ou le secret marketing n’est pas configuré.</p>');
  const expected = createHmac('sha256', secret).update(uid).digest('hex'), a = Buffer.from(token), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return page(403, 'Lien invalide', '<p>Ce lien de désinscription n’est pas valide.</p>');

  if (req.method === 'GET') {
    return page(200, 'Se désabonner des annonces ?', `<p style="line-height:1.7;color:#3f4d3f">Tu ne recevras plus les annonces et e-mails promotionnels de ChessReview. Les e-mails essentiels (paiement, abonnement, compte) continueront d’être envoyés.</p><form method="POST" action="${url.pathname}${url.search.replace(/&/g, '&amp;')}"><button style="margin-top:18px;background:#9bd56e;color:#0f1a13;border:0;border-radius:12px;padding:14px 26px;font:bold 16px Arial,sans-serif;cursor:pointer">Confirmer la désinscription</button></form>`);
  }
  try {
    const { db } = adminServices();
    await db.collection('users').doc(uid).set({ settings: { marketingConsent: false }, marketingUnsubscribedAt: new Date() }, { merge: true });
    return page(200, 'Tu es désinscrit', '<p style="line-height:1.7;color:#3f4d3f">C’est fait : tu ne recevras plus les annonces et e-mails promotionnels de ChessReview.</p><p><a href="/" style="color:#4a7a38;font-weight:bold">Retour à ChessReview</a></p>');
  } catch (e) { console.error('unsubscribe', e); return page(503, 'Indisponible', '<p>Désinscription temporairement indisponible. Réessaie dans un instant.</p>'); }
};
