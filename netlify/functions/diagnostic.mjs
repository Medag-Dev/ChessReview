// GET /.netlify/functions/diagnostic?token=<MAKETOU_WEBHOOK_TOKEN>[&sendTo=adresse@mail.com]
// Teste chaque maillon (variables, Firebase, Maketou, SendPulse) et dit EXACTEMENT ce qui échoue. N'affiche jamais de secret.
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { json, adminEmails, siteBase } from '../lib/http.mjs';
import { adminServices } from '../lib/firebase.mjs';
import { MAKETOU_BASE } from '../lib/maketou.mjs';
import { sendEmail, mailConfigured } from '../lib/sendpulse.mjs';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async req => {
  const env = process.env;
  const url = new URL(req.url);
  if (!env.MAKETOU_WEBHOOK_TOKEN || !same(env.MAKETOU_WEBHOOK_TOKEN, url.searchParams.get('token') || '')) return json(401, { error: 'Ajoute ?token=<valeur de MAKETOU_WEBHOOK_TOKEN> à l’adresse.' });
  const out = { site: siteBase(env, req), checks: {} };
  const step = async (name, fn) => { try { out.checks[name] = await fn(); } catch (e) { out.checks[name] = 'ÉCHEC : ' + String(e.message).slice(0, 220); } };

  await step('variables', async () => {
    const need = ['MAKETOU_API_KEY', 'MAKETOU_WEBHOOK_TOKEN', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'ADMIN_EMAILS', 'MAKETOU_BASIC_PRODUCT_ID', 'MAKETOU_PREMIUM_PRODUCT_ID', 'MAKETOU_BASIC_ANNUAL_PRODUCT_ID', 'MAKETOU_PREMIUM_ANNUAL_PRODUCT_ID', 'SENDPULSE_FROM_EMAIL'];
    const missing = need.filter(k => !env[k]);
    const badIds = need.filter(k => k.includes('PRODUCT_ID') && env[k] && !UUID.test(String(env[k]).trim())).map(k => k + ' (doit être un identifiant du type 550e8400-e29b-41d4-a716-446655440000)');
    if (!(env.SENDPULSE_API_KEY || (env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET))) missing.push('SENDPULSE_API_KEY (ou CLIENT_ID + CLIENT_SECRET)');
    return missing.length || badIds.length ? `PROBLÈME — manquantes : ${missing.join(', ') || 'aucune'} ; invalides : ${badIds.join(', ') || 'aucune'}` : 'OK';
  });
  await step('admins', async () => adminEmails(env).length ? `OK (${adminEmails(env).length} adresse(s) : ${adminEmails(env).join(', ')})` : 'PROBLÈME — ADMIN_EMAILS est vide');
  await step('firebase', async () => { const { auth } = adminServices(env); const r = await auth.listUsers(1); return `OK (${r.users.length ? 'comptes lisibles' : 'aucun compte'})`; });
  await step('maketou_cle_api', async () => {
    const r = await fetch(`${MAKETOU_BASE}/${randomUUID()}`, { headers: { Authorization: `Bearer ${env.MAKETOU_API_KEY}`, Accept: 'application/json' } });
    if (r.status === 404) return 'OK (clé acceptée par Maketou)';
    if (r.status === 401) return 'PROBLÈME — Maketou refuse la clé API (MAKETOU_API_KEY fausse, tronquée ou d’une autre boutique)';
    return `Réponse inattendue ${r.status}`;
  });
  await step('sendpulse_auth', async () => {
    if (!mailConfigured(env)) return 'PROBLÈME — SendPulse non configuré';
    const key = env.SENDPULSE_API_KEY;
    let token = key;
    if (!token) {
      const r = await fetch('https://api.sendpulse.com/oauth/access_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grant_type: 'client_credentials', client_id: env.SENDPULSE_CLIENT_ID, client_secret: env.SENDPULSE_CLIENT_SECRET }) });
      token = (await r.json().catch(() => ({}))).access_token;
      if (!token) return 'PROBLÈME — ID/secret SendPulse refusés';
    }
    const r = await fetch('https://api.sendpulse.com/user/info', { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? 'OK (SendPulse accepte les identifiants)' : `PROBLÈME — SendPulse répond ${r.status} (clé API invalide)`;
  });
  const to = url.searchParams.get('sendTo');
  if (to) await step('envoi_email_test', async () => { await sendEmail({ to, name: 'Test', subject: 'Test ChessReview', templateData: { name: 'Test', title: 'Test d’envoi', intro: 'Si tu lis ce message, SendPulse fonctionne.', url: siteBase(env, req) + '/', lang: 'fr' }, text: 'Test SendPulse' }, env); return 'OK — e-mail envoyé à ' + to; });
  return json(200, out);
};
