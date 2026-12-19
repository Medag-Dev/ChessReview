// GET /api/chesscom?path=player/<user>/games/archives  -> https://api.chess.com/pub/<path>
// Proxy de lecture seule (données publiques). Les erreurs HTTP (404, 429…) sont transmises telles quelles.
import { json } from '../lib/http.mjs';

const ALLOWED = /^player\/[A-Za-z0-9_-]{2,40}(?:\/(?:stats|games(?:\/archives|\/\d{4}\/\d{2}(?:\/pgn)?)?))?$/;

export default async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Méthode non autorisée.' });
  const path = String(new URL(req.url).searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
  if (!ALLOWED.test(path)) return json(400, { error: 'Chemin de requête invalide.' });
  try {
    const upstream = await fetch(`https://api.chess.com/pub/${path}`, {
      headers: { Accept: path.endsWith('/pgn') ? 'application/x-chess-pgn, text/plain, */*' : 'application/json', 'User-Agent': 'ChessReview/2.0 (public game archive reader)' },
      signal: AbortSignal.timeout(20000)
    });
    const headers = { 'Content-Type': upstream.headers.get('content-type') || 'application/json', 'Cache-Control': upstream.ok ? 'public, max-age=120' : 'no-store' };
    const retry = upstream.headers.get('retry-after'); if (retry) headers['Retry-After'] = retry;
    return new Response(await upstream.text(), { status: upstream.status, headers });
  } catch (e) {
    const timeout = e?.name === 'TimeoutError';
    return json(timeout ? 504 : 502, { error: timeout ? 'Chess.com met trop de temps à répondre.' : 'Chess.com est injoignable pour le moment.' });
  }
};
