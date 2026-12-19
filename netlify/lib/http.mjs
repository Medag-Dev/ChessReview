// Utilitaires HTTP partagés par les Netlify Functions.
export function json(status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }
  });
}

export function parseOrigins(env = process.env) {
  return String(env.ALLOWED_ORIGINS || env.SITE_URL || '')
    .split(',').map(v => v.trim().replace(/\/+$/, '')).filter(Boolean);
}

// Si l'en-tête Origin est présent, il doit figurer dans ALLOWED_ORIGINS / SITE_URL.
export function originAllowed(req, env = process.env) {
  const origin = req.headers.get('origin');
  if (!origin) return true; // appels serveur à serveur : le jeton Firebase reste obligatoire
  return parseOrigins(env).includes(origin.replace(/\/+$/, ''));
}

export function bearerToken(req) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}
