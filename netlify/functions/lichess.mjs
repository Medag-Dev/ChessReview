// GET /api/lichess?path=user/<name> | games/user/<name>[&format=pgn]   (lecture seule, données publiques)
// L'application interroge Lichess directement (CORS autorisé) ; ce proxy reste disponible en repli.
import { json } from '../lib/http.mjs';

export default async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Méthode non autorisée.' });
  const q = new URL(req.url).searchParams;
  const path = String(q.get('path') || '').replace(/^\/+|\/+$/g, '');
  if (!/^user\/[A-Za-z0-9_-]{2,30}$/.test(path) && !/^games\/user\/[A-Za-z0-9_-]{2,30}$/.test(path)) return json(400, { error: 'Chemin Lichess non pris en charge.' });
  const accept = q.get('format') === 'pgn' ? 'application/x-chess-pgn' : 'application/json';
  try {
    const upstream = await fetch(`https://lichess.org/api/${path}${path.startsWith('games/') ? '?max=12&opening=true' : ''}`, {
      headers: { Accept: accept, 'User-Agent': 'ChessAnalyx/2.0' }, signal: AbortSignal.timeout(20000)
    });
    const headers = { 'Content-Type': upstream.headers.get('content-type') || accept, 'Cache-Control': upstream.ok ? 'public, max-age=300' : 'no-store' };
    const retry = upstream.headers.get('retry-after'); if (retry) headers['Retry-After'] = retry;
    return new Response(await upstream.text(), { status: upstream.status, headers });
  } catch (e) {
    return json(e?.name === 'TimeoutError' ? 504 : 502, { error: 'Lichess est injoignable pour le moment.' });
  }
};
