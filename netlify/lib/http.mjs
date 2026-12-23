// Utilitaires HTTP partagés par les Netlify Functions.
export function json(status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }
  });
}

const clean = v => String(v || '').trim().replace(/\/+$/, '').toLowerCase();
const hostOnly = v => { try { return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).host.replace(/^www\./, ''); } catch { return ''; } };

export function parseOrigins(env = process.env) {
  return [env.ALLOWED_ORIGINS, env.SITE_URL, env.URL, env.DEPLOY_URL, env.DEPLOY_PRIME_URL]
    .flatMap(v => String(v || '').split(',')).map(clean).filter(Boolean);
}

// URL publique du site : SITE_URL, sinon l'URL Netlify, sinon l'origine de la requête.
export function siteBase(env = process.env, req = null) {
  const fromEnv = clean(env.SITE_URL) || clean(env.URL);
  if (/^https:\/\//.test(fromEnv)) return fromEnv;
  try { return req ? new URL(req.url).origin : fromEnv; } catch { return fromEnv; }
}

// L'origine est acceptée si elle est : listée (ALLOWED_ORIGINS / SITE_URL / URL Netlify),
// identique au site qui reçoit la requête (même origine), la variante www / sans www, ou localhost (netlify dev).
// Le jeton Firebase reste obligatoire sur chaque fonction : ce contrôle n'est qu'une protection supplémentaire.
export function originAllowed(req, env = process.env) {
  const origin = clean(req.headers.get('origin'));
  if (!origin) return true; // appels serveur à serveur : le jeton Firebase reste obligatoire
  if (parseOrigins(env).includes(origin)) return true;
  const oh = hostOnly(origin);
  if (!oh) return false;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(new URL(origin).host)) return true;
  const own = [req.headers.get('x-forwarded-host'), req.headers.get('host'), (() => { try { return new URL(req.url).host; } catch { return ''; } })()];
  if (own.some(h => h && hostOnly(h) === oh)) return true;
  return parseOrigins(env).some(o => hostOnly(o) === oh);
}

export function bearerToken(req) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

// Liste des administrateurs (ADMIN_EMAILS) : tolère espaces, guillemets, point-virgule et majuscules.
export function adminEmails(env = process.env) {
  return String(env.ADMIN_EMAILS || '').split(/[,;\s]+/).map(x => x.trim().replace(/^["']+|["']+$/g, '').toLowerCase()).filter(Boolean);
}
// Accès admin : l'adresse doit figurer dans ADMIN_EMAILS ET être vérifiée (sinon n'importe qui
// pourrait créer un compte mot de passe avec l'adresse de l'administrateur).
export const isAdminUser = (token, env = process.env) => token?.email_verified === true && isAdminEmail(token.email, env);
export const isAdminEmail = (email, env = process.env) => !!email && adminEmails(env).includes(String(email).trim().toLowerCase());
