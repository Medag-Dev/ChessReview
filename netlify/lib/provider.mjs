// Envoi d'e-mails multi-prestataires : Resend, Postmark, Brevo ou SendPulse (au choix via EMAIL_PROVIDER).
// category : 'transactional' (paiement, abonnement…) ou 'promotional' (annonces, promotions).
// Les e-mails promotionnels portent l'en-tête « List-Unsubscribe » + « List-Unsubscribe-Post » (désabonnement en un clic,
// exigé par Gmail/Yahoo) quand le prestataire le permet (tous sauf SendPulse, dont l'API n'accepte pas d'en-têtes).
import { sendEmail as sendViaSendPulse, sendPulseConfigured } from './sendpulse.mjs';

export const FREE_MAIL = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|aol|proton|protonmail|gmx)\./i;

export const fromAddress = (env = process.env) => ({
  email: String(env.EMAIL_FROM || env.SENDPULSE_FROM_EMAIL || '').trim(),
  name: String(env.EMAIL_FROM_NAME || env.SENDPULSE_FROM_NAME || 'ChessReview').trim()
});
const KEYS = {
  resend: env => !!env.RESEND_API_KEY,
  postmark: env => !!env.POSTMARK_SERVER_TOKEN,
  brevo: env => !!env.BREVO_API_KEY,
  sendpulse: env => sendPulseConfigured(env)
};
export const PROVIDERS = Object.keys(KEYS);

// Prestataire utilisé : EMAIL_PROVIDER s'il est défini, sinon le premier dont les identifiants sont présents.
export function activeProvider(env = process.env) {
  const wanted = String(env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (wanted) return PROVIDERS.includes(wanted) ? wanted : '';
  return PROVIDERS.find(p => KEYS[p](env)) || '';
}
export function mailConfigured(env = process.env) {
  const p = activeProvider(env);
  return !!p && !!fromAddress(env).email && KEYS[p](env);
}
export function configProblem(env = process.env) {
  const wanted = String(env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (wanted && !PROVIDERS.includes(wanted)) return `EMAIL_PROVIDER « ${wanted} » inconnu (valeurs : ${PROVIDERS.join(', ')}).`;
  const p = activeProvider(env);
  if (!p) return 'Aucun prestataire d’e-mail configuré (RESEND_API_KEY, POSTMARK_SERVER_TOKEN, BREVO_API_KEY ou SENDPULSE_API_KEY).';
  if (!KEYS[p](env)) return `Identifiants ${p} manquants.`;
  if (!fromAddress(env).email) return 'Adresse expéditeur manquante (EMAIL_FROM).';
  return '';
}

const clip = (v, n = 300) => String(v ?? '').slice(0, n);
async function call(url, init, label) {
  let res;
  try { res = await fetch(url, init); } catch (e) { throw new Error(`${label} injoignable : ${e.message}`); }
  const text = await res.text();
  let data = {}; try { data = JSON.parse(text); } catch { /* réponse non JSON */ }
  if (!res.ok) throw new Error(`${label} a refusé l’envoi (${res.status}) : ${clip(data.message || data.error?.message || data.Message || text)}`);
  return data;
}
const unsubHeaders = url => url ? { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};

export async function deliver({ to, name, subject, html, text, category = 'transactional', unsubscribeUrl = '', replyTo = '', tag = '' }, env = process.env) {
  const problem = configProblem(env);
  if (problem) throw new Error(problem);
  const provider = activeProvider(env), from = fromAddress(env);
  const promo = category === 'promotional';
  const headers = promo ? unsubHeaders(unsubscribeUrl) : {};
  const reply = String(replyTo || env.EMAIL_REPLY_TO || '').trim();
  const label = { resend: 'Resend', postmark: 'Postmark', brevo: 'Brevo', sendpulse: 'SendPulse' }[provider];
  const fromHeader = `${from.name.replace(/[<>"]/g, '')} <${from.email}>`;

  if (provider === 'resend') {
    const body = { from: fromHeader, to: [to], subject, html, text, headers, tags: [{ name: 'category', value: promo ? 'promotional' : 'transactional' }, ...(tag ? [{ name: 'type', value: String(tag).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) }] : [])] };
    if (reply) body.reply_to = reply;
    if (!Object.keys(headers).length) delete body.headers;
    return call('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, label);
  }
  if (provider === 'postmark') {
    const body = { From: fromHeader, To: name ? `${String(name).replace(/[<>",]/g, '')} <${to}>` : to, Subject: subject, HtmlBody: html, TextBody: text, MessageStream: promo ? (env.POSTMARK_BROADCAST_STREAM || 'broadcast') : (env.POSTMARK_TRANSACTIONAL_STREAM || 'outbound'), Tag: tag ? String(tag).slice(0, 1000) : undefined, TrackOpens: false, TrackLinks: 'None' };
    if (reply) body.ReplyTo = reply;
    if (Object.keys(headers).length) body.Headers = Object.entries(headers).map(([Name, Value]) => ({ Name, Value }));
    const r = await call('https://api.postmarkapp.com/email', { method: 'POST', headers: { 'X-Postmark-Server-Token': env.POSTMARK_SERVER_TOKEN, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, label);
    if (r.ErrorCode) throw new Error(`Postmark : ${clip(r.Message)}`);
    return r;
  }
  if (provider === 'brevo') {
    const body = { sender: { name: from.name, email: from.email }, to: [{ email: to, ...(name ? { name } : {}) }], subject, htmlContent: html, textContent: text, tags: [promo ? 'promotional' : 'transactional'] };
    if (reply) body.replyTo = { email: reply };
    if (Object.keys(headers).length) body.headers = headers;
    return call('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body) }, label);
  }
  // SendPulse : l'API SMTP n'accepte pas d'en-têtes personnalisés (le lien de désinscription reste dans le corps du message).
  return sendViaSendPulse({ to, name, subject, html, text }, env);
}

// Vérifie que les identifiants sont acceptés SANS envoyer d'e-mail. Retourne un texte lisible.
export async function checkProvider(env = process.env) {
  const p = activeProvider(env);
  const get = async (url, headers) => { const r = await fetch(url, { headers }); return r.status; };
  if (p === 'resend') {
    const r = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` } });
    if (r.status === 200) return 'OK (clé Resend acceptée)';
    const body = await r.json().catch(() => ({}));
    if (/restricted/i.test(`${body.name} ${body.message}`)) return 'OK (clé Resend « envoi uniquement » : le test d’envoi fait foi)';
    return `PROBLÈME — clé Resend refusée (${r.status}) : ${clip(body.message, 120)}`;
  }
  if (p === 'postmark') { const s = await get('https://api.postmarkapp.com/server', { 'X-Postmark-Server-Token': env.POSTMARK_SERVER_TOKEN, Accept: 'application/json' }); return s === 200 ? 'OK (token Postmark accepté)' : s === 401 ? 'PROBLÈME — token Postmark refusé' : `Réponse ${s}`; }
  if (p === 'brevo') { const s = await get('https://api.brevo.com/v3/account', { 'api-key': env.BREVO_API_KEY, accept: 'application/json' }); return s === 200 ? 'OK (clé Brevo acceptée)' : s === 401 ? 'PROBLÈME — clé Brevo refusée' : `Réponse ${s}`; }
  if (p === 'sendpulse') {
    const key = env.SENDPULSE_API_KEY; let token = key;
    if (!token) { const r = await fetch('https://api.sendpulse.com/oauth/access_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grant_type: 'client_credentials', client_id: env.SENDPULSE_CLIENT_ID, client_secret: env.SENDPULSE_CLIENT_SECRET }) }); token = (await r.json().catch(() => ({}))).access_token; if (!token) return 'PROBLÈME — ID/secret SendPulse refusés'; }
    const s = await get('https://api.sendpulse.com/user/info', { Authorization: `Bearer ${token}` });
    return s === 200 ? 'OK (SendPulse accepte les identifiants)' : `PROBLÈME — SendPulse répond ${s}`;
  }
  return 'PROBLÈME — aucun prestataire configuré';
}
