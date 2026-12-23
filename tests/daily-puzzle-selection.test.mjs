import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDailyPuzzleBatch } from '../netlify/lib/puzzle-selection.mjs';
import puzzleSeed from '../site/data/puzzles-seed.js';

const corpus = Array.from({ length: 1502 }, (_, i) => ({ i: `lichess-${i}`, f: `fen-${i}`, m: `moves-${i}`, r: 800 + i }));

test('daily puzzle batch contains 200 distinct real corpus entries', () => {
  const batch = selectDailyPuzzleBatch(corpus, '2026-12-23', { validate: () => true });
  assert.equal(batch.length, 200);
  assert.equal(new Set(batch.map(p => p.i)).size, 200);
  assert.ok(batch.every(p => p.d === '2026-12-23' && p.k === 'daily-rotation'));
});

test('daily batch rotates deterministically when the date changes', () => {
  const today = selectDailyPuzzleBatch(corpus, '2026-12-23', { validate: () => true });
  const tomorrow = selectDailyPuzzleBatch(corpus, '2026-12-24', { validate: () => true });
  assert.deepEqual(today, selectDailyPuzzleBatch(corpus, '2026-12-23', { validate: () => true }));
  assert.notDeepEqual(today.map(p => p.i), tomorrow.map(p => p.i));
});

test('invalid entries and source duplicates are excluded', () => {
  const pool = [{ i: 'a', f: 'fen', m: 'moves' }, { i: 'b', f: 'fen', m: 'moves' }, { i: 'c', f: 'fen', m: 'moves' }];
  const result = selectDailyPuzzleBatch(pool, '2026-12-23', { excludeIds: ['a'], validate: p => p.i !== 'c' });
  assert.deepEqual(result.map(p => p.i), ['b']);
});


test('the production CC0 corpus can supply the requested 200-puzzle daily set', () => {
  assert.ok(puzzleSeed.length >= 200);
  const lichessCorpus = puzzleSeed.filter(p => p.s === 'lichess');
  assert.ok(lichessCorpus.length >= 200);
  assert.ok(lichessCorpus.every(p => p.i && p.f && p.m));
  const batch = selectDailyPuzzleBatch(lichessCorpus, '2026-12-23', { validate: () => true });
  assert.equal(batch.length, 200);
  assert.equal(new Set(batch.map(p => p.i)).size, 200);
});
