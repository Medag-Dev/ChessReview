import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../site/vendor/chess.js';
import { FEATURED_BOTS } from '../site/bot-profiles.mjs';
import { BOARD_STYLES, PIECE_SETS, getPieceSrc } from '../site/board-theme.mjs';

test('FEATURED_BOTS contient 20 personnages originaux + AGChess et Le Champion', () => {
  assert.equal(FEATURED_BOTS.length, 22);
  const agchess = FEATURED_BOTS.find(b => b.name === 'AGChess');
  const champion = FEATURED_BOTS.find(b => b.name === 'Le Champion');
  assert.ok(agchess && agchess.isBoss && agchess.limitStrength === false);
  assert.ok(champion && champion.isBoss && champion.style === 'positionnel');
  for (const bot of FEATURED_BOTS) {
    assert.ok(bot.name && bot.story && bot.favoriteOpenings && bot.quotes?.start);
    assert.ok(bot.avatar && bot.avatar.bg);
  }
});

test('board-theme fournit des styles et jeux de pièces cohérents', () => {
  assert.ok(Object.keys(BOARD_STYLES).length >= 5);
  assert.ok(Object.keys(PIECE_SETS).length >= 5);
  assert.equal(getPieceSrc('w', 'k', 'staunton'), 'images/pieces/staunton/wk.svg');
  assert.equal(getPieceSrc('b', 'q', 'classic'), 'images/pieces/bq.svg');
});

test('toutes les leçons de learn.mjs couvrent les 5 catégories avec des coups légaux', async () => {
  // learn.mjs utilise document uniquement dans initLearnPage, l'import top-level est sûr
  const src = readFileSync(new URL('../site/learn.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("category: 'Règles'"));
  assert.ok(src.includes("category: 'Tactiques'"));
  assert.ok(src.includes("category:'Ouvertures'") || src.includes("category: 'Ouvertures'"));
  assert.ok(src.includes("category: 'Stratégie'"));
  assert.ok(src.includes("category: 'Finales'"));
  const { OPENINGS } = await import('../site/learn.mjs');
  for (const lesson of OPENINGS) {
    const chess = new Chess(lesson.startFen || undefined);
    for (const san of lesson.moves) {
      assert.ok(chess.move(san), `Coup illégal ${san} dans ${lesson.id}`);
    }
  }
});

test('aucune référence audio Chess.com ne subsiste dans site/', () => {
  const scriptSrc = readFileSync(new URL('../site/script.js', import.meta.url), 'utf8');
  const soundsSrc = readFileSync(new URL('../site/sounds.js', import.meta.url), 'utf8');
  assert.equal(scriptSrc.includes('chesscomfiles.com'), false);
  assert.equal(soundsSrc.includes('ca-sound-control'), false);
  assert.equal(soundsSrc.includes('ca-sound-test'), false);
});

test('multiplayer.mjs bloque les flèches/analyses côté serveur pendant une partie active', () => {
  const mpSrc = readFileSync(new URL('../netlify/functions/multiplayer.mjs', import.meta.url), 'utf8');
  assert.ok(mpSrc.includes("['arrows', 'hint', 'eval', 'analysis'].includes(action)"));
  assert.ok(mpSrc.includes('arrowsAllowed'));
});
