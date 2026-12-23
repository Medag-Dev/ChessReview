// GET /.netlify/functions/diagnostic?token=<DIAGNOSTIC_TOKEN>[&sendTo=adresse@mail.com][&kind=promo]
// Teste chaque maillon (variables, Firebase, Maketou, SendPulse) et dit EXACTEMENT ce qui échoue. N'affiche jamais de secret.
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { json, adminEmails, siteBase } from '../lib/http.mjs';
import { adminServices } from '../lib/firebase.mjs';
import { MAKETOU_BASE } from '../lib/maketou.mjs';
import { deliver, activeProvider, configProblem, checkProvider, fromAddress, FREE_MAIL } from '../lib/provider.mjs';
import { buildMail } from '../lib/mailer.mjs';
import { unsubscribeUrl } from '../lib/sendpulse.mjs';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async req => {
  const env = process.env;
  const url = new URL(req.url);
  // Désactivé tant que DIAGNOSTIC_TOKEN (32 caractères minimum) n'est pas défini.
  const secret = String(env.DIAGNOSTIC_TOKEN || '');
  if (secret.length < 32 || !same(secret, url.searchParams.get('token') || '')) return json(404, { error: 'Introuvable.' });
  const out = { site: siteBase(env, req), checks: {} };
  const step = async (name, fn) => { try { out.checks[name] = await fn(); } catch (e) { out.checks[name] = 'ÉCHEC : ' + String(e.message).slice(0, 220); } };

  await step('variables', async () => {
    const need = ['MAKETOU_API_KEY', 'MAKETOU_WEBHOOK_TOKEN', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'ADMIN_EMAILS', 'MAKETOU_BASIC_PRODUCT_ID', 'MAKETOU_PREMIUM_PRODUCT_ID', 'MAKETOU_BASIC_ANNUAL_PRODUCT_ID', 'MAKETOU_PREMIUM_ANNUAL_PRODUCT_ID'];
    const missing = need.filter(k => !env[k]);
    const badIds = need.filter(k => k.includes('PRODUCT_ID') && env[k] && !UUID.test(String(env[k]).trim())).map(k => k + ' (doit être un identifiant du type 550e8400-e29b-41d4-a716-446655440000)');
    return missing.length || badIds.length ? `PROBLÈME — manquantes : ${missing.join(', ') || 'aucune'} ; invalides : ${badIds.join(', ') || 'aucune'}` : 'OK';
  });
  await step('admins', async () => adminEmails(env).length ? `OK (${adminEmails(env).length} adresse(s))` : 'PROBLÈME — ADMIN_EMAILS est vide');
  await step('firebase', async () => { const { auth } = adminServices(env); const r = await auth.listUsers(1); return `OK (${r.users.length ? 'comptes lisibles' : 'aucun compte'})`; });
  await step('maketou_cle_api', async () => {
    const r = await fetch(`${MAKETOU_BASE}/${randomUUID()}`, { headers: { Authorization: `Bearer ${env.MAKETOU_API_KEY}`, Accept: 'application/json' } });
    if (r.status === 404) return 'OK (clé acceptée par Maketou)';
    if (r.status === 401) return 'PROBLÈME — Maketou refuse la clé API (MAKETOU_API_KEY fausse, tronquée ou d’une autre boutique)';
    return `Réponse inattendue ${r.status}`;
  });
  await step('email_prestataire', async () => {
    const p = activeProvider(env), bad = configProblem(env);
    return bad ? `PROBLÈME — ${bad}` : `Prestataire utilisé : ${p}`;
  });
  await step('email_expediteur', async () => {
    const f = fromAddress(env);
    if (!f.email) return 'PROBLÈME — EMAIL_FROM manquant';
    if (FREE_MAIL.test(f.email)) return `PROBLÈME — ${f.email} est une adresse gratuite (Gmail/Outlook/Yahoo…) : tu risques des problèmes d’authentification et de délivrabilité. Utilise une adresse de TON domaine (ex. no-reply@tondomaine.com) et vérifie ce domaine chez le prestataire.`;
    return `OK (${f.email})`;
  });
  await step('email_identifiants', async () => checkProvider(env));
  await step('desinscription_un_clic', async () => {
    const u = unsubscribeUrl('test', env);
    if (!u) return 'PROBLÈME — SITE_URL ou MARKETING_UNSUBSCRIBE_SECRET manquant : lien de désinscription impossible';
    return activeProvider(env) === 'sendpulse' ? 'Lien OK, mais SendPulse n’accepte pas l’en-tête « un clic » (Resend, Postmark ou Brevo le permettent)' : 'OK (en-têtes List-Unsubscribe ajoutés aux promotions)';
  });
  const to = url.searchParams.get('sendTo');
  if (to) await step('envoi_email_test', async () => {
    if (!adminEmails(env).includes(to.trim().toLowerCase())) return 'REFUSÉ — l’envoi de test est réservé aux adresses de ADMIN_EMAILS';
    const promo = url.searchParams.get('kind') === 'promo';
    const m = buildMail(promo ? 'promotion' : 'payment_success', { name: 'Test', lang: 'fr', base: siteBase(env, req), plan: 'premium', period: 'monthly', expiresAt: Date.now() + 30 * 864e5, subject: 'Test promotion ChessAnalyx', title: 'Test de promotion', message: 'Si tu lis ce message, l’envoi fonctionne.', code: 'TEST10', cta: 'Ouvrir', url: siteBase(env, req) + '/', unsubscribe: unsubscribeUrl('test', env) });
    await deliver({ to, name: 'Test', subject: m.subject, html: m.html, text: m.text, category: promo ? 'promotional' : 'transactional', unsubscribeUrl: promo ? unsubscribeUrl('test', env) : '', tag: 'diagnostic' }, env);
    return `OK — e-mail ${promo ? 'promotionnel' : 'transactionnel'} envoyé à ${to}`;
  });
  return json(200, out);
};
