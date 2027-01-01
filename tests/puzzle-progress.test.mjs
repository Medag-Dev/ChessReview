import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPuzzleStats, emptyDailySide, mergePuzzleStats, mergeSolvedPuzzleIds } from '../site/puzzle-progress.mjs';
import { resolveAccess } from '../site/plans.js';

test('empty progress has independent daily source counters', () => {
  const stats = emptyPuzzleStats();
  assert.equal(stats.daily.lichess.played, 0);
  assert.equal(stats.daily.chesscom.solved, 0);
  assert.deepEqual(stats.training.history, []);
});

test('merge keeps the latest daily result and the strongest counters', () => {
  const local = emptyPuzzleStats();
  const cloud = emptyPuzzleStats();
  local.daily.lichess = { played: 3, solved: 2, streak: 2, best: 4, lastDate: '2026-12-22', lastResult: 'solved' };
  cloud.daily.lichess = { played: 5, solved: 3, streak: 0, best: 6, lastDate: '2026-12-23', lastResult: 'failed' };
  const merged = mergePuzzleStats(local, cloud);
  assert.equal(merged.daily.lichess.played, 5);
  assert.equal(merged.daily.lichess.solved, 3);
  assert.equal(merged.daily.lichess.best, 6);
  assert.equal(merged.daily.lichess.lastDate, '2026-12-23');
  assert.equal(merged.daily.lichess.lastResult, 'failed');
});

test('training history merges without duplicate puzzle/day entries and is capped', () => {
  const local = emptyPuzzleStats(), cloud = emptyPuzzleStats();
  local.training = { played: 2, solved: 1, wrong: 1, history: [{ d: '2026-12-22', id: 'p1', ok: true }] };
  cloud.training = { played: 4, solved: 2, wrong: 2, history: [{ d: '2026-12-22', id: 'p1', ok: true }, { d: '2026-12-23', id: 'p2', ok: false }] };
  const merged = mergePuzzleStats(local, cloud);
  assert.equal(merged.training.played, 4);
  assert.equal(merged.training.history.length, 2);
  assert.equal(merged.training.history[0].id, 'p2');
});

test('solved puzzle ids are deduplicated, validated and capped', () => {
  const merged = mergeSolvedPuzzleIds(['a', 'b', '', 3], ['b', 'c', 'x'.repeat(181)]);
  assert.deepEqual(merged, ['a', 'b', 'c']);
  assert.equal(mergeSolvedPuzzleIds(Array.from({ length: 5100 }, (_, i) => `p${i}`)).length, 5000);
});

test('accounts without creation date have no access; paid plans unlock their limits', () => {
  assert.equal(resolveAccess({ now: 1000 }).active, false);
  assert.equal(resolveAccess({ now: 1000 }).maxProfiles, 0);
  assert.equal(resolveAccess({ subscription: { plan: 'basic', status: 'active' }, now: 1000 }).maxProfiles, 10);
  assert.equal(resolveAccess({ subscription: { plan: 'premium', status: 'active' }, now: 1000 }).maxProfiles, 20);
  assert.equal(resolveAccess({ subscription: { plan: 'premium', status: 'active', expiresAt: 999 }, now: 1000 }).active, false);
});


test('daily progress merges unique puzzle attempts across devices', () => {
  const local = emptyPuzzleStats(), cloud = emptyPuzzleStats();
  local.daily.lichess = { ...emptyDailySide(), played: 2, solved: 1, lastDate: '2026-12-23', lastResult: 'solved', lastSolvedDate: '2026-12-23', history: [
    { d: '2026-12-23', id: 'daily-a', ok: true }, { d: '2026-12-23', id: 'daily-b', ok: false }
  ] };
  cloud.daily.lichess = { ...emptyDailySide(), played: 2, solved: 2, lastDate: '2026-12-23', lastResult: 'solved', lastSolvedDate: '2026-12-23', history: [
    { d: '2026-12-23', id: 'daily-b', ok: false }, { d: '2026-12-23', id: 'daily-c', ok: true }
  ] };
  const merged = mergePuzzleStats(local, cloud).daily.lichess;
  assert.equal(merged.history.length, 3);
  assert.equal(merged.played, 3);
  assert.equal(merged.solved, 2);
  assert.equal(merged.lastSolvedDate, '2026-12-23');
});
