import { createHmac } from 'node:crypto';
// SendPulse SMTP REST API. Secrets are read only from Netlify environment variables.
import { Buffer } from 'node:buffer';

export const APP_NAME = 'ChessAnalyx';
export const CONTACT_EMAIL = 'contact@chessanalyx.com';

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

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function unsubscribeUrl(uid, env = process.env) {
  const base = env.SITE_URL || env.URL, secret = env.MARKETING_UNSUBSCRIBE_SECRET; if (!secret || !base) return '';
  const token = createHmac('sha256', secret).update(String(uid)).digest('hex');
  return `${String(base).replace(/\/+$/, '')}/.netlify/functions/unsubscribe?uid=${encodeURIComponent(uid)}&token=${token}`;
}
const PALETTE = { green: '#b6f36a', walnut: '#d8a878', classic: '#c9a074', obsidian: '#b9c2cc', 'wood-dark': '#e0b98c' };
const TONES = { success: '#b6f36a', warning: '#ffb454', danger: '#ff7a6b', promo: '#f2d06b', info: '#7ee0ff' };
const paragraphs = (text, color = '#3c4a41') => String(text ?? '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => `<p style="margin:0 0 16px;font-size:16px;line-height:1.72;color:${color}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

// Gabarit e-mail ChessAnalyx : mise en page originale (tableaux + styles en ligne, compatible Gmail,
// Outlook, Apple Mail et mode sombre forcé). kind/tone : success | warning | danger | promo | info.
export function emailHtml({
  name = 'Joueur', title, intro, details = [], badge = '', icon = '♞', logoUrl = '', tone = 'info', preheader = '',
  cta = '', url = '', note = '', footer = '', lang = 'fr', unsubscribe = '', contactEmail = ''
}) {
  const fr = lang !== 'en';
  const accent = TONES[tone] || PALETTE.green;
  const ink = '#0b1711', ink2 = '#12261b', paper = '#ffffff', soft = '#f4f8f1', line = '#dfe8d9', body = '#3c4a41', muted = '#6f7d71';
  const support = contactEmail || (typeof process !== 'undefined' && process.env.SUPPORT_EMAIL) || CONTACT_EMAIL;
  const font = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const pre = String(preheader || intro || title || '').replace(/\s+/g, ' ').slice(0, 120);
  const year = new Date().getFullYear();
  const safeUrl = /^https?:\/\//i.test(String(url || '')) ? url : '';
  const domain = (() => { try { return new URL(safeUrl).host.replace(/^www\./, ''); } catch { return 'chessanalyx.com'; } })();

  const brand = logoUrl
    ? `<img src="${esc(logoUrl)}" width="44" height="44" alt="${APP_NAME}" style="display:block;width:44px;height:44px;border:0;border-radius:12px;outline:none;text-decoration:none;background:#0b1a12">`
    : `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td width="44" height="44" align="center" valign="middle" bgcolor="${accent}" style="width:44px;height:44px;border-radius:12px;font-size:24px;line-height:44px;color:${ink}">${esc(icon)}</td></tr></table>`;
  const ribbon = Array.from({ length: 30 }, (_, i) => `<td height="6" style="height:6px;background:${i % 5 === 4 ? accent : (i % 2 ? '#1a3a29' : '#12261b')};font-size:0;line-height:0">&nbsp;</td>`).join('');
  const rows = details.filter(d => d && d.value).map((d, i, all) => `<tr>
      <td style="padding:13px 18px;font-size:13px;letter-spacing:.2px;color:${muted};${i < all.length - 1 ? `border-bottom:1px solid ${line};` : ''}">${esc(d.label)}</td>
      <td align="right" style="padding:13px 18px;font-size:14px;font-weight:700;color:#132118;${i < all.length - 1 ? `border-bottom:1px solid ${line};` : ''}">${esc(d.value)}</td>
    </tr>`).join('');
  const button = safeUrl && cta ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0 6px"><tr>
      <td align="center" bgcolor="${accent}" style="border-radius:14px;box-shadow:0 8px 20px rgba(15,40,25,.18)">
        <a href="${esc(safeUrl)}" target="_blank" rel="noopener" style="display:inline-block;padding:16px 34px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;line-height:20px;color:${ink};text-decoration:none;border-radius:14px">${esc(cta)} &nbsp;&rarr;</a>
      </td></tr></table>` : '';
  const linkFallback = safeUrl ? `<p style="margin:14px 0 0;font-size:12px;line-height:1.6;color:${muted}">${fr ? 'Le bouton ne fonctionne pas ? Copie ce lien dans ton navigateur :' : 'Button not working? Copy this link into your browser:'}<br><a href="${esc(safeUrl)}" target="_blank" rel="noopener" style="color:#3d7a2c;word-break:break-all">${esc(safeUrl)}</a></p>` : '';
  const unsubBlock = unsubscribe ? `<p style="margin:10px 0 0;font-size:12px;line-height:1.6;color:${muted}"><a href="${esc(unsubscribe)}" target="_blank" rel="noopener" style="color:#3d7a2c;text-decoration:underline">${fr ? 'Se désabonner des annonces et promotions' : 'Unsubscribe from announcements and promotions'}</a> &nbsp;·&nbsp; ${fr ? 'Gérer mes préférences dans Paramètres' : 'Manage preferences in Settings'}</p>` : '';

  return `<!doctype html>
<html lang="${fr ? 'fr' : 'en'}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(title || APP_NAME)}</title>
<style>
  @media (max-width:620px){ .ca-wrap{width:100%!important} .ca-pad{padding-left:24px!important;padding-right:24px!important} .ca-h1{font-size:25px!important;line-height:1.2!important} .ca-btn a{display:block!important;padding-left:18px!important;padding-right:18px!important} }
  a{text-decoration:none}
  @media (prefers-color-scheme:dark){ .ca-bg{background:#0d1511!important} }
</style>
</head>
<body style="margin:0;padding:0;width:100%;background:#eaf0e6;${font};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#eaf0e6">${esc(pre)}${'&nbsp;&zwnj;'.repeat(40)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="ca-bg" style="background:#eaf0e6">
<tr><td align="center" style="padding:30px 12px 34px">
  <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" class="ca-wrap" style="width:100%;max-width:600px;background:${paper};border-radius:24px;overflow:hidden;border:1px solid ${line};box-shadow:0 24px 60px rgba(12,32,20,.14)">
    <!-- En-tête -->
    <tr><td bgcolor="${ink}" style="background:${ink};background-image:linear-gradient(135deg,#12291c 0%,#0a1711 62%,#0b1a12 100%);padding:30px 36px 32px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
        <td valign="middle"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td valign="middle" style="font-size:0;line-height:0">${brand}</td>
          <td valign="middle" style="padding-left:13px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:21px;font-weight:800;letter-spacing:-.3px;color:#ffffff">Chess<span style="color:${accent}">Analyx</span></td>
        </tr></table></td>
        <td align="right" valign="middle" style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:1.4px;color:#8fa796;text-transform:uppercase;white-space:nowrap">${fr ? 'Studio d’analyse' : 'Analysis studio'}</td>
      </tr></table>
      ${badge ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px"><tr><td style="padding:6px 13px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid ${accent};font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:1.6px;color:${accent};text-transform:uppercase">${esc(badge)}</td></tr></table>` : ''}
      <h1 class="ca-h1" style="margin:${badge ? '16px' : '26px'} 0 0;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:30px;line-height:1.2;font-weight:800;letter-spacing:-.7px;color:#ffffff">${esc(title || '')}</h1>
    </td></tr>
    <tr><td style="padding:0;font-size:0;line-height:0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed"><tr>${ribbon}</tr></table></td></tr>
    <!-- Corps -->
    <tr><td class="ca-pad" style="padding:34px 36px 8px">
      <p style="margin:0 0 18px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:17px;font-weight:700;color:#132118">${fr ? 'Bonjour' : 'Hello'} ${esc(name)},</p>
      ${paragraphs(intro, body)}
      ${rows ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 6px;background:${soft};border:1px solid ${line};border-radius:16px;border-collapse:separate;overflow:hidden">${rows}</table>` : ''}
      ${button ? `<div class="ca-btn">${button}</div>` : ''}
      ${safeUrl && cta ? linkFallback : ''}
      ${note ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 0"><tr><td style="padding:13px 16px;border-left:3px solid ${accent};border-radius:8px;background:${soft};font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.65;color:${muted}">${esc(note)}</td></tr></table>` : ''}
    </td></tr>
    <!-- Aide -->
    <tr><td class="ca-pad" style="padding:24px 36px 30px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid ${line}"><tr><td style="padding-top:20px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.7;color:${muted}">
        ${fr ? 'Une question, une idée ou un souci ? Réponds à cet e-mail ou écris-nous à' : 'A question, an idea or an issue? Reply to this email or write to us at'}
        <a href="mailto:${esc(support)}" style="color:#2f6a22;font-weight:700">${esc(support)}</a>.<br>
        ${fr ? 'Nous répondons généralement sous 24 h ouvrées.' : 'We usually reply within 24 business hours.'}
      </td></tr></table>
    </td></tr>
    <!-- Pied de page -->
    <tr><td bgcolor="${soft}" style="background:${soft};padding:22px 36px;border-top:1px solid ${line}">
      <p style="margin:0;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:${muted}">${esc(footer || (fr ? 'Tu reçois cet e-mail parce que tu possèdes un compte ChessAnalyx.' : 'You are receiving this email because you have a ChessAnalyx account.'))}</p>
      ${unsubBlock}
      <p style="margin:14px 0 0;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:1.6;color:#90a094">© ${year} ${APP_NAME} · ${esc(domain)} · ${fr ? 'Comprends chaque coup.' : 'Understand every move.'}</p>
    </td></tr>
  </table>
  <p style="margin:16px 0 0;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:1.6;color:#87978b">${fr ? 'E-mail transactionnel envoyé par ChessAnalyx. Ne transfère pas les liens personnels qu’il contient.' : 'Transactional email sent by ChessAnalyx. Do not forward the personal links it contains.'}</p>
</td></tr>
</table>
</body>
</html>`;
}

export function emailText({ name = 'Joueur', title, intro, details = [], cta = '', url = '', note = '', footer = '', unsubscribe = '', lang = 'fr', contactEmail = '' }) {
  const fr = lang !== 'en';
  const support = contactEmail || CONTACT_EMAIL;
  return [
    `${fr ? 'Bonjour' : 'Hello'} ${name},`, '', String(title || '').toUpperCase(), '',
    String(intro || ''),
    ...(details.length ? ['', ...details.filter(d => d && d.value).map(d => `${d.label} : ${d.value}`)] : []),
    ...(url && cta ? ['', `${cta} : ${url}`] : []),
    ...(note ? ['', note] : []),
    '', footer || (fr ? 'Tu reçois cet e-mail à propos de ton compte ChessAnalyx.' : 'You are receiving this email about your ChessAnalyx account.'),
    `${fr ? 'Contact' : 'Contact'} : ${support}`,
    ...(unsubscribe ? [`${fr ? 'Se désabonner' : 'Unsubscribe'} : ${unsubscribe}`] : []),
    '', `— ${APP_NAME} · ${fr ? 'Comprends chaque coup.' : 'Understand every move.'}`
  ].join('\n');
}

export function sendPulseTemplateVariables(data = {}) {
  const palette = { green: '#b6f36a', walnut: '#d8a878', classic: '#c9a074', obsidian: '#b9c2cc', 'wood-dark': '#e0b98c' };
  const lang = data.lang === 'en' ? 'en' : 'fr';
  return {
    language: lang, greeting: lang === 'en' ? 'Hello' : 'Bonjour', name: data.name || 'Joueur',
    email_title: data.title || APP_NAME, email_message: data.intro || '',
    cta_url: data.url || '', cta_label: data.cta || (lang === 'en' ? 'Open ChessAnalyx' : 'Ouvrir ChessAnalyx'),
    header_background: data.theme === 'light' ? '#f6f8f4' : '#0b1711',
    header_text: data.theme === 'light' ? '#132118' : '#ffffff',
    accent_color: palette[data.boardStyle] || palette.green,
    legal_text: data.footer || (lang === 'en' ? 'You receive this email about your ChessAnalyx account.' : 'Tu reçois cet e-mail à propos de ton compte ChessAnalyx.'),
    unsubscribe_url: data.unsubscribe || '',
    unsubscribe_label: data.unsubscribe ? (lang === 'en' ? 'Unsubscribe' : 'Se désabonner') : ''
  };
}

export async function sendEmail({ to, name, subject, html, text = '', templateData = null }, env = process.env) {
  const fromEmail = env.EMAIL_FROM || env.SENDPULSE_FROM_EMAIL;
  if (!fromEmail) throw new Error('Adresse expéditeur manquante (EMAIL_FROM).');
  const token = await accessToken(env);
  const email = {
    subject, from: { name: env.EMAIL_FROM_NAME || env.SENDPULSE_FROM_NAME || APP_NAME, email: fromEmail },
    to: [{ email: to, name: name || to }]
  };
  // Le modèle HTML est généré par ChessAnalyx : aucun modèle SendPulse externe n'est requis.
  const mailData = templateData || { name, title: subject, intro: text, url: env.SITE_URL || env.URL };
  email.html = Buffer.from(html || emailHtml(mailData), 'utf8').toString('base64');
  email.text = text || emailText(mailData);
  const post = tk => fetch('https://api.sendpulse.com/smtp/emails', { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  let res = await post(token);
  // Clé API refusée (401) : on retente avec l'authentification OAuth (ID + secret API SendPulse) si elle est configurée.
  if (res.status === 401 && env.SENDPULSE_API_KEY && env.SENDPULSE_CLIENT_ID && env.SENDPULSE_CLIENT_SECRET) res = await post(await accessToken(env, true));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`SendPulse send failed (${res.status}): ${JSON.stringify(data).slice(0, 400)}`);
  return data;
}
