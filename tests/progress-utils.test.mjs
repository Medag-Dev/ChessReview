import test from 'node:test';
import assert from 'node:assert/strict';
import { recordLearningActivity } from '../site/progress-utils.mjs';

test('les activités ajoutent XP, parties, puzzles et leçons sans écraser les compteurs', () => {
  const first = recordLearningActivity({}, { amount: 40, reason: 'game', date: new Date('2026-12-20T10:00:00Z') });
  const second = recordLearningActivity(first, { amount: 10, reason: 'puzzle', date: new Date('2026-12-20T12:00:00Z') });
  const third = recordLearningActivity(second, { amount: 25, reason: 'lesson', lessonId: 'italian', date: new Date('2026-12-20T14:00:00Z') });
  assert.equal(third.xp, 75);
  assert.equal(third.gamesPlayed, 1);
  assert.equal(third.puzzlesSolved, 1);
  assert.deepEqual(third.lessons, ['italian']);
  assert.ok(third.badges.includes('first-game'));
  assert.ok(third.badges.includes('first-puzzle'));
  assert.ok(third.badges.includes('first-lesson'));
});

test('la série quotidienne augmente une fois par jour et se réinitialise après une journée manquée', () => {
  const day1 = recordLearningActivity({}, { amount: 10, reason: 'puzzle', date: new Date('2026-12-20T10:00:00Z') });
  const sameDay = recordLearningActivity(day1, { amount: 10, reason: 'game', date: new Date('2026-12-20T20:00:00Z') });
  const day2 = recordLearningActivity(sameDay, { amount: 10, reason: 'game', date: new Date('2026-12-21T10:00:00Z') });
  const day4 = recordLearningActivity(day2, { amount: 10, reason: 'game', date: new Date('2026-12-23T10:00:00Z') });
  assert.equal(sameDay.dailyStreak, 1);
  assert.equal(day2.dailyStreak, 2);
  assert.equal(day4.dailyStreak, 1);
});

test('les badges de niveau sont accordés au seuil de 250 XP', () => {
  const progress = recordLearningActivity({ xp: 240 }, { amount: 10, reason: 'lesson', lessonId: 'sicilian', date: new Date('2026-12-20T10:00:00Z') });
  assert.ok(progress.badges.includes('level-2'));
});
