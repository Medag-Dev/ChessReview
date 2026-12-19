import { createHmac } from 'node:crypto';
// SendPulse SMTP REST API. Secrets are read only from Netlify environment variables.
import { Buffer } from 'node:buffer';

let tokenCache = { value: '', expiresAt: 0 };
export function mailConfigured(env = process.env) {
  return !!env.SENDPULSE_FROM_EMAIL && !!(env.SENDPULSE_API_KEY || (env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET));
}
async function accessToken(env = process.env, forceOAuth = false) {
  if (env.SENDPULSE_API_KEY && !forceOAuth) return env.SENDPULSE_API_KEY;
  if (tokenCache.value && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.value;
  if (!env.SENDPULSE_CLIENT_ID || !env.SENDPULSE_CLIENT_SECRET) throw new Error('SendPulse API credentials are missing.');
  const res = await fetch('https://api.sendpulse.com/oauth/access_token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', client_id: env.SENDPULSE_CLIENT_ID, client_secret: env.SENDPULSE_CLIENT_SECRET })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`SendPulse authentication failed (${res.status}).`);
  tokenCache = { value: data.access_token, expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000 };
  return tokenCache.value;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
export function unsubscribeUrl(uid, env = process.env) {
  const base = env.SITE_URL || env.URL; if (!env.MARKETING_UNSUBSCRIBE_SECRET || !base) return '';
  const token=createHmac('sha256',env.MARKETING_UNSUBSCRIBE_SECRET).update(String(uid)).digest('hex');
  return `${String(base).replace(/\/+$/,'')}/.netlify/functions/unsubscribe?uid=${encodeURIComponent(uid)}&token=${token}`;
}
export function emailHtml({ name = 'Joueur', title, intro, cta = 'Découvrir ChessReview', url, footer = 'Tu reçois cet e-mail à propos de ton compte ChessReview.', theme = 'dark', boardStyle = 'green', lang = 'fr', unsubscribe = '' }) {
  const palette = { green: '#9bd56e', walnut: '#c79a6b', classic: '#b58863', obsidian: '#aeb4bd', 'wood-dark': '#c9a77b' };
  const accent = palette[boardStyle] || palette.green;
  const bg = theme === 'light' ? '#f6f8f4' : '#132018';
  const headText = theme === 'light' ? '#1d2a1e' : '#ffffff';
  const greeting = lang === 'en' ? 'Hello' : 'Bonjour';
  return `<!doctype html><html lang="${lang === 'en' ? 'en' : 'fr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f2f5ef;font-family:Arial,sans-serif;color:#1d2a1e"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border-radius:18px;overflow:hidden"><tr><td style="background:${bg};padding:28px 32px;color:${headText}"><div style="font-size:12px;letter-spacing:2px;color:${accent};font-weight:bold">CHESSREVIEW</div><h1 style="font-size:27px;line-height:1.2;margin:12px 0 0">${esc(title)}</h1></td></tr><tr><td style="padding:32px"><p style="font-size:16px">${greeting} ${esc(name)},</p><p style="font-size:15px;line-height:1.7;color:#526052">${esc(intro)}</p><p style="margin:28px 0"><a href="${esc(url)}" style="display:inline-block;background:${accent};color:#132018;text-decoration:none;padding:14px 22px;border-radius:9px;font-weight:bold">${esc(cta)}</a></p><p style="font-size:12px;line-height:1.6;color:#849084">${esc(footer)} ${unsubscribe ? `<a href="${esc(unsubscribe)}" style="color:#567d43">${lang === 'en' ? 'Unsubscribe' : 'Se désabonner'}</a>` : ''}</p></td></tr><tr><td style="padding:18px 32px;background:#f6f8f4;color:#879184;font-size:11px">ChessReview · Développé par MedagDev · <a href="mailto:MedagDev@outlook.com" style="color:#567d43">MedagDev@outlook.com</a></td></tr></table></td></tr></table></body></html>`;
}
export function sendPulseTemplateVariables(data = {}) {
  const palette = { green: '#9bd56e', walnut: '#c79a6b', classic: '#b58863', obsidian: '#aeb4bd', 'wood-dark': '#c9a77b' };
  const lang = data.lang === 'en' ? 'en' : 'fr';
  return {
    language: lang, greeting: lang === 'en' ? 'Hello' : 'Bonjour', name: data.name || 'Joueur',
    email_title: data.title || 'ChessReview', email_message: data.intro || '',
    cta_url: data.url || '', cta_label: data.cta || (lang === 'en' ? 'Open ChessReview' : 'Ouvrir ChessReview'),
    header_background: data.theme === 'light' ? '#f6f8f4' : '#132018',
    header_text: data.theme === 'light' ? '#1d2a1e' : '#ffffff',
    accent_color: palette[data.boardStyle] || palette.green,
    legal_text: data.footer || (lang === 'en' ? 'You receive this email about your ChessReview account.' : 'Tu reçois cet e-mail à propos de ton compte ChessReview.'),
    unsubscribe_url: data.unsubscribe || '',
    unsubscribe_label: data.unsubscribe ? (lang === 'en' ? 'Unsubscribe' : 'Se désabonner') : ''
  };
}

export async function sendEmail({ to, name, subject, html, text = '', templateData = null }, env = process.env) {
  if (!env.SENDPULSE_FROM_EMAIL) throw new Error('SENDPULSE_FROM_EMAIL is missing.');
  const token = await accessToken(env);
  const email = {
    subject, from: { name: env.SENDPULSE_FROM_NAME || 'ChessReview', email: env.SENDPULSE_FROM_EMAIL },
    to: [{ email: to, name: name || to }]
  };
  if (env.SENDPULSE_TEMPLATE_ID && templateData) {
    email.template = { id: /^\d+$/.test(String(env.SENDPULSE_TEMPLATE_ID)) ? Number(env.SENDPULSE_TEMPLATE_ID) : env.SENDPULSE_TEMPLATE_ID, variables: sendPulseTemplateVariables(templateData) };
  } else {
    email.html = Buffer.from(html || emailHtml(templateData || { name, title: subject, intro: text, url: env.SITE_URL }), 'utf8').toString('base64');
    email.text = text || subject;
  }
  const post = tk => fetch('https://api.sendpulse.com/smtp/emails', { method:'POST', headers:{ Authorization:`Bearer ${tk}`, 'Content-Type':'application/json' }, body:JSON.stringify({ email }) });
  let res = await post(token);
  // Clé API refusée (401) : on retente avec l'authentification OAuth (ID + secret API SendPulse) si elle est configurée.
  if (res.status === 401 && env.SENDPULSE_API_KEY && env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET) res = await post(await accessToken(env, true));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`SendPulse send failed (${res.status}): ${JSON.stringify(data).slice(0,400)}`);
  return data;
}
