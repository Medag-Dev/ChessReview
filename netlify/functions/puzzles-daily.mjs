// GET /.netlify/functions/puzzles-daily?d=YYYY-MM-DD
// Flux quotidien d'énigmes : puzzle du jour Lichess (licence CC0), problème du jour Chess.com
// et quelques énigmes Chess.com supplémentaires pour enrichir la bibliothèque chaque jour.
// Les réponses sont mises en cache une heure côté CDN ; le site garde toujours la bibliothèque locale en secours.
import { Chess } from 'chess.js';
import puzzleSeed from '../../site/data/puzzles-seed.js';
import { selectDailyPuzzleBatch } from '../lib/puzzle-selection.mjs';

const UA = 'ChessAnalyx/1.0 (daily puzzles; https://chessanalyx.com)';
const json = (status, payload, cache = 'no-store') => new Response(JSON.stringify(payload), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' }
});
const today = () => new Date().toISOString().slice(0, 10);

async function fetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

function chesscomMovesToUci(fen, pgn) {
  try {
    const parsed = new Chess();
    if (fen) parsed.load(fen);
    parsed.loadPgn(String(pgn || ''));
    return parsed.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')).join(' ');
  } catch { return ''; }
}

function shortHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

async function lichessDaily(date) {
  const j = await fetchJson('https://lichess.org/api/puzzle/daily');
  const p = j?.puzzle || {}, g = j?.game || {};
  if (!p.id || !Array.isArray(p.solution) || !p.solution.length || p.initialPly == null || !g.pgn) return null;
  const full = new Chess();
  full.loadPgn(g.pgn);
  const history = full.history({ verbose: true });
  const initialPly = Number(p.initialPly);
  if (!Number.isInteger(initialPly) || initialPly < 0 || initialPly > history.length) return null;
  // Lichess initialPly désigne la position après ces demi-coups.
  // Le coup de résolution est le premier élément de solution : ne pas jouer un coup de plus.
  const pre = new Chess();
  for (let i = 0; i < initialPly; i++) {
    if (!pre.move(history[i].san)) return null;
  }
  return {
    i: `li-${p.id}`, s: 'lichess', f: pre.fen(), u: '',
    m: p.solution.join(' '), r: Number(p.rating) || 1500, t: (p.themes || []).join(' '), a: Date.now(), d: date,
    l: `https://lichess.org/training/${p.id}`, n: ''
  };
}

function chesscomPuzzle(j, date, id, title, kind = 'daily') {
  const fen = j?.fen, moves = chesscomMovesToUci(fen, j?.pgn || '');
  if (!fen || !moves) return null;
  const count = moves.split(' ').length;
  return {
    i: id, s: 'chesscom', f: fen, u: '', m: moves, r: Math.min(2800, 1100 + count * 110),
    t: 'puzzle daily chesscom', a: Date.now(), d: date, k: kind, l: j.url || 'https://www.chess.com/daily', n: String(title || j.title || 'Daily puzzle').slice(0, 120)
  };
}

async function chesscomDaily(date) {
  const j = await fetchJson('https://api.chess.com/pub/puzzle');
  return chesscomPuzzle(j, date, `cc-${date}`, j?.title || 'Problème du jour Chess.com', 'daily');
}

// Énigmes Chess.com aléatoires ajoutées chaque jour à la bibliothèque (identifiant stable par date + position).
async function chesscomExtras(date) {
  const results = await Promise.allSettled([
    fetchJson('https://api.chess.com/pub/puzzle/random'), fetchJson('https://api.chess.com/pub/puzzle/random')
  ]);
  const seen = new Set(); const out = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    const j = r.value || {};
    const key = `${j.fen}|${j.pgn}`;
    if (!j.fen || seen.has(key)) continue;
    seen.add(key);
    const p = chesscomPuzzle(j, date, `ccx-${date}-${shortHash(key)}`, j.title || 'Énigme Chess.com', 'extra');
    if (p) out.push(p);
  }
  return out;
}

export default async (req) => {
  let date = today();
  try {
    const asked = new URL(req.url).searchParams.get('d');
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(asked || ''))) date = asked;
  } catch {}
  const [li, cc, extras] = await Promise.allSettled([lichessDaily(date), chesscomDaily(date), chesscomExtras(date)]);
  const featured = [li, cc].map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean);
  const extraList = extras.status === 'fulfilled' ? extras.value : [];
  for (const p of extraList) if (!featured.some(x => x.f === p.f)) featured.push(p);

  // 200 énigmes réelles et sous licence CC0, issues de la base Lichess déjà embarquée.
  // La sélection tourne chaque jour de façon déterministe : aucun puzzle fictif n'est généré.
  const daily = selectDailyPuzzleBatch(puzzleSeed.filter(p => p.s === 'lichess'), date, {
    limit: 200,
    excludeIds: featured.map(p => p.i),
    validate: source => {
      const board = new Chess(source.f);
      if (source.u) {
        const u = source.u;
        if (!board.move({ from: u.slice(0,2), to: u.slice(2,4), promotion: u[4] || undefined })) return false;
      }
      for (const u of String(source.m).trim().split(/\s+/)) {
        if (u.length < 4) return false;
        const move = board.move({ from: u.slice(0,2), to: u.slice(2,4), promotion: u[4] || undefined });
        if (!move) return false;
      }
      return true;
    }
  });
  const puzzles = [...featured, ...daily];
  if (!puzzles.length) return json(503, { date, puzzles: [], error: 'Sources d’énigmes momentanément indisponibles.' });
  return json(200, { date, dailyCount: daily.length, puzzles }, 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
};
