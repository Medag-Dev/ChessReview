import { createHmac } from 'node:crypto';
// SendPulse SMTP REST API. Secrets are read only from Netlify environment variables.
import { Buffer } from 'node:buffer';

let tokenCache = { value: '', expiresAt: 0 };
export function sendPulseConfigured(env = process.env) {
  return !!(env.SENDPULSE_API_KEY || (env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET));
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
  const base = env.SITE_URL || env.URL, secret = env.MARKETING_UNSUBSCRIBE_SECRET; if (!secret || !base) return '';
  const token=createHmac('sha256',secret).update(String(uid)).digest('hex');
  return `${String(base).replace(/\/+$/,'')}/.netlify/functions/unsubscribe?uid=${encodeURIComponent(uid)}&token=${token}`;
}
const PALETTE = { green: '#9bd56e', walnut: '#c79a6b', classic: '#b58863', obsidian: '#aeb4bd', 'wood-dark': '#c9a77b' };
const TONES = { success: '#9bd56e', warning: '#f2b45a', promo: '#e9c46a', info: '' };
const paragraphs = text => String(text ?? '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;color:#3f4d3f">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

// Gabarit e-mail ChessReview (tableaux + styles en ligne : compatible Gmail, Outlook, Apple Mail).
// kind/tone : success | warning | promo | info. details : [{label, value}]. unsubscribe : lien (e-mails promotionnels uniquement).
export function emailHtml({ name = 'Joueur', title, intro, details = [], badge = '', icon = '♞', logoUrl = '', tone = 'info', preheader = '', cta = '', url = '', note = '', footer = '', theme = 'dark', boardStyle = 'green', lang = 'fr', unsubscribe = '' }) {
  const accent = TONES[tone] || PALETTE[boardStyle] || PALETTE.green;
  const dark = '#0f1a13', mid = '#1d2e22';
  const fr = lang !== 'en';
  const support = (typeof process !== 'undefined' && process.env.SUPPORT_EMAIL) || 'MedagDev@outlook.com';
  const strip = Array.from({ length: 24 }, (_, i) => `<td width="4.1666%" height="8" style="background:${i % 2 ? accent : mid};font-size:0;line-height:0">&nbsp;</td>`).join('');
  const rows = details.filter(d => d && d.value).map((d, i, all) => `<tr><td style="padding:13px 18px;font-size:13px;color:#6b786b;${i < all.length - 1 ? 'border-bottom:1px solid #e3eadd;' : ''}">${esc(d.label)}</td><td align="right" style="padding:13px 18px;font-size:14px;font-weight:bold;color:#16231a;${i < all.length - 1 ? 'border-bottom:1px solid #e3eadd;' : ''}">${esc(d.value)}</td></tr>`).join('');
  const button = url && cta ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 8px"><tr><td align="center" bgcolor="${accent}" style="border-radius:12px"><a href="${esc(url)}" target="_blank" style="display:inline-block;padding:16px 32px;font-size:16px;font-weight:bold;color:${dark};text-decoration:none;border-radius:12px;font-family:Arial,Helvetica,sans-serif">${esc(cta)} &rarr;</a></td></tr></table>` : '';
  const pre = String(preheader || intro || title || '').replace(/\s+/g, ' ').slice(0, 110);
  return `<!doctype html><html lang="${fr ? 'fr' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:#eaf0e5;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#eaf0e5;font-size:1px;line-height:1px">${esc(pre)}${'&nbsp;&zwnj;'.repeat(30)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eaf0e5"><tr><td align="center" style="padding:32px 12px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;border:1px solid #d9e4d2"><tr><td bgcolor="${dark}" style="background:${dark};padding:34px 38px 30px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td><table role="presentation" cellspacing="0" cellpadding="0"><tr>${logoUrl ? `<td width="44" height="44" style="width:44px;height:44px;border-radius:12px;font-size:0;line-height:0"><img src="${esc(logoUrl)}" width="44" height="44" alt="ChessReview" style="display:block;width:44px;height:44px;border:0;border-radius:12px;outline:none;text-decoration:none"></td>` : `<td width="44" height="44" align="center" bgcolor="${accent}" style="background:${accent};border-radius:12px;font-size:26px;line-height:44px;color:${dark}">${esc(icon)}</td>`}<td style="padding-left:12px;font-size:20px;font-weight:bold;color:#ffffff;letter-spacing:-.3px">Chess<span style="color:${accent}">Review</span></td></tr></table></td></tr>${badge ? `<tr><td style="padding-top:26px"><span style="display:inline-block;padding:6px 13px;border-radius:30px;background:${mid};border:1px solid ${accent};font-size:11px;font-weight:bold;letter-spacing:1.6px;color:${accent}">${esc(String(badge).toUpperCase())}</span></td></tr>` : ''}<tr><td style="padding-top:${badge ? 14 : 26}px;font-size:30px;line-height:1.2;font-weight:bold;color:#ffffff;letter-spacing:-.6px">${esc(title)}</td></tr></table></td></tr><tr><td style="padding:0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed"><tr>${strip}</tr></table></td></tr><tr><td style="padding:36px 38px 10px"><p style="margin:0 0 18px;font-size:17px;font-weight:bold;color:#16231a">${fr ? 'Bonjour' : 'Hello'} ${esc(name)},</p>${paragraphs(intro)}${rows ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:22px 0 6px;background:#f5f8f2;border:1px solid #e0e9d9;border-radius:14px">${rows}</table>` : ''}${button}${note ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#6b786b">${esc(note)}</p>` : ''}</td></tr><tr><td style="padding:22px 38px 34px"><div style="height:1px;background:#e3eadd;margin-bottom:20px"></div><p style="margin:0;font-size:13px;line-height:1.6;color:#6b786b">${fr ? 'Une question ? Réponds simplement à cet e-mail ou écris-nous à' : 'Any question? Just reply to this email or write to us at'} <a href="mailto:${esc(support)}" style="color:#4a7a38;font-weight:bold">${esc(support)}</a>.</p></td></tr><tr><td bgcolor="#f5f8f2" style="background:#f5f8f2;padding:22px 38px;border-top:1px solid #e3eadd"><p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#7c897c">${esc(footer || (fr ? 'Tu reçois cet e-mail parce que tu as un compte ChessReview.' : 'You are receiving this email because you have a ChessReview account.'))}${unsubscribe ? ` <a href="${esc(unsubscribe)}" style="color:#4a7a38;text-decoration:underline">${fr ? 'Se désabonner des annonces' : 'Unsubscribe from announcements'}</a>` : ''}</p><p style="margin:0;font-size:11px;color:#98a498">ChessReview · ${fr ? 'Développé par' : 'Built by'} MedagDev</p></td></tr></table></td></tr></table></body></html>`;
}
export function emailText({ name = 'Joueur', title, intro, details = [], cta = '', url = '', note = '', footer = '', unsubscribe = '', lang = 'fr' }) {
  const fr = lang !== 'en';
  return [`${fr ? 'Bonjour' : 'Hello'} ${name},`, '', title, '', String(intro || ''), ...(details.length ? ['', ...details.filter(d => d && d.value).map(d => `${d.label} : ${d.value}`)] : []), ...(url ? ['', `${cta || 'ChessReview'} : ${url}`] : []), ...(note ? ['', note] : []), '', footer || 'ChessReview', ...(unsubscribe ? [`${fr ? 'Se désabonner' : 'Unsubscribe'} : ${unsubscribe}`] : [])].join('\n');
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
  const fromEmail = env.EMAIL_FROM || env.SENDPULSE_FROM_EMAIL;
  if (!fromEmail) throw new Error('Adresse expéditeur manquante (EMAIL_FROM).');
  const token = await accessToken(env);
  const email = {
    subject, from: { name: env.EMAIL_FROM_NAME || env.SENDPULSE_FROM_NAME || 'ChessReview', email: fromEmail },
    to: [{ email: to, name: name || to }]
  };
  if (env.SENDPULSE_USE_TEMPLATE === 'true' && env.SENDPULSE_TEMPLATE_ID && templateData) {
    email.template = { id: /^\d+$/.test(String(env.SENDPULSE_TEMPLATE_ID)) ? Number(env.SENDPULSE_TEMPLATE_ID) : env.SENDPULSE_TEMPLATE_ID, variables: sendPulseTemplateVariables(templateData) };
  } else {
    const data = templateData || { name, title: subject, intro: text, url: env.SITE_URL || env.URL };
    email.html = Buffer.from(html || emailHtml(data), 'utf8').toString('base64');
    email.text = text || emailText(data);
  }
  const post = tk => fetch('https://api.sendpulse.com/smtp/emails', { method:'POST', headers:{ Authorization:`Bearer ${tk}`, 'Content-Type':'application/json' }, body:JSON.stringify({ email }) });
  let res = await post(token);
  // Clé API refusée (401) : on retente avec l'authentification OAuth (ID + secret API SendPulse) si elle est configurée.
  if (res.status === 401 && env.SENDPULSE_API_KEY && env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET) res = await post(await accessToken(env, true));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`SendPulse send failed (${res.status}): ${JSON.stringify(data).slice(0,400)}`);
  return data;
}
