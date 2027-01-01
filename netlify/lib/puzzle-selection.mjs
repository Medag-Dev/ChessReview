// Sélection stable et renouvelée de puzzles authentiques à partir d'un corpus existant.
function shortHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export function selectDailyPuzzleBatch(pool, date, { limit = 200, excludeIds = [], validate = () => true } = {}) {
  if (!Array.isArray(pool) || !pool.length) return [];
  const dayNumber = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000) || 0;
  const seed = Number.parseInt(shortHash(date), 36) || 0;
  const start = (Math.abs(seed) + dayNumber * 137) % pool.length;
  const seen = new Set(excludeIds);
  const daily = [];
  for (let offset = 0; offset < pool.length && daily.length < Math.max(0, limit); offset++) {
    const source = pool[(start + offset) % pool.length];
    if (!source?.i || seen.has(source.i) || !source.f || !source.m) continue;
    let valid = false;
    try { valid = !!validate(source); } catch { valid = false; }
    if (!valid) continue;
    seen.add(source.i);
    daily.push({ ...source, d: date, k: 'daily-rotation' });
  }
  return daily;
}
