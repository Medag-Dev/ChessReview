const localDay = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function recordLearningActivity(current = {}, { amount = 0, reason = 'activity', lessonId = null, date = new Date() } = {}) {
  const next = { ...current };
  next.xp = Math.max(0, Number(next.xp) || 0) + Math.max(0, Number(amount) || 0);
  next.gamesPlayed = Math.max(0, Number(next.gamesPlayed) || 0) + (reason === 'game' ? 1 : 0);
  next.puzzlesSolved = Math.max(0, Number(next.puzzlesSolved) || 0) + (reason === 'puzzle' ? 1 : 0);
  next.lessons = [...new Set([...(Array.isArray(next.lessons) ? next.lessons : []), ...(reason === 'lesson' && lessonId ? [lessonId] : [])])].slice(0, 100);
  const today = localDay(date), yesterdayDate = new Date(date); yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localDay(yesterdayDate);
  if (next.lastActiveDate !== today) next.dailyStreak = next.lastActiveDate === yesterday ? (Number(next.dailyStreak) || 0) + 1 : 1;
  next.lastActiveDate = today;
  const badges = new Set(Array.isArray(next.badges) ? next.badges : []);
  if (next.gamesPlayed > 0) badges.add('first-game');
  if (next.puzzlesSolved > 0) badges.add('first-puzzle');
  if (next.lessons.length > 0) badges.add('first-lesson');
  if (next.xp >= 250) badges.add('level-2');
  if (next.dailyStreak >= 7) badges.add('streak-7');
  next.badges = [...badges].slice(0, 30);
  next.updatedAt = date.toISOString();
  return next;
}
export { localDay };
