// Fonctions pures de progression : partageables entre l'application et les tests Node.
export const emptyDailySide = () => ({ played: 0, solved: 0, streak: 0, best: 0, lastDate: '', lastResult: '', lastSolvedDate: '', history: [] });
export const emptyPuzzleStats = () => ({
  daily: { lichess: emptyDailySide(), chesscom: emptyDailySide() },
  training: { played: 0, solved: 0, wrong: 0, history: [] }
});

const count = value => Math.max(0, Math.floor(Number(value) || 0));

export function mergePuzzleStats(localStats = {}, cloudStats = {}) {
  const out = emptyPuzzleStats();
  for (const source of ['lichess', 'chesscom']) {
    const a = localStats?.daily?.[source] || emptyDailySide();
    const b = cloudStats?.daily?.[source] || emptyDailySide();
    const latest = String(a.lastDate || '') >= String(b.lastDate || '') ? a : b;
    const dailyHistory = new Map();
    for (const h of [...(Array.isArray(a.history) ? a.history : []), ...(Array.isArray(b.history) ? b.history : [])]) {
      if (!h || typeof h.id !== 'string' || typeof h.d !== 'string') continue;
      dailyHistory.set(`${h.d}:${h.id}`, { d: h.d, id: h.id, ok: !!h.ok });
    }
    const history = [...dailyHistory.values()].sort((x, y) => y.d.localeCompare(x.d)).slice(0, 1000);
    out.daily[source] = {
      played: Math.max(count(a.played), count(b.played), history.length),
      solved: Math.max(count(a.solved), count(b.solved), history.filter(h => h.ok).length),
      streak: count(latest.streak),
      best: Math.max(count(a.best), count(b.best)),
      lastDate: String(latest.lastDate || ''),
      lastResult: latest.lastResult === 'solved' ? 'solved' : latest.lastResult === 'failed' ? 'failed' : '',
      lastSolvedDate: String([a.lastSolvedDate, b.lastSolvedDate].filter(Boolean).sort().at(-1) || ''),
      history
    };
  }
  const a = localStats?.training || {}, b = cloudStats?.training || {};
  const history = new Map();
  for (const h of [...(Array.isArray(a.history) ? a.history : []), ...(Array.isArray(b.history) ? b.history : [])]) {
    if (!h || typeof h.id !== 'string' || typeof h.d !== 'string') continue;
    history.set(`${h.d}:${h.id}`, {
      d: h.d, id: h.id, ok: !!h.ok, r: count(h.r), s: h.s === 'chesscom' ? 'chesscom' : 'lichess', t: String(h.t || '')
    });
  }
  out.training = {
    played: Math.max(count(a.played), count(b.played)),
    solved: Math.max(count(a.solved), count(b.solved)),
    wrong: Math.max(count(a.wrong), count(b.wrong)),
    history: [...history.values()].sort((x, y) => y.d.localeCompare(x.d)).slice(0, 80)
  };
  return out;
}

export function mergeSolvedPuzzleIds(...lists) {
  const ids = new Set();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const id of list) if (typeof id === 'string' && id.length > 0 && id.length <= 180) ids.add(id);
  }
  return [...ids].slice(-5000);
}
