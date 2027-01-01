import test from 'node:test';
import assert from 'node:assert/strict';
import { BOT_PROFILES } from '../site/bot-profiles.mjs';

test('le catalogue contient 1 000 profils avec identifiants uniques', () => {
  assert.equal(BOT_PROFILES.length, 1000);
  assert.equal(new Set(BOT_PROFILES.map(bot => bot.id)).size, 1000);
  assert.equal(new Set(BOT_PROFILES.map(bot => [bot.elo, bot.style, bot.skill, bot.depth, bot.variety, bot.contempt].join('|'))).size, 1000);
});
test('les profils couvrent plusieurs forces et styles', () => {
  assert.ok(Math.min(...BOT_PROFILES.map(bot => bot.elo)) >= 700);
  assert.ok(Math.max(...BOT_PROFILES.map(bot => bot.elo)) >= 2700);
  assert.ok(new Set(BOT_PROFILES.map(bot => bot.style)).size >= 5);
  assert.ok(new Set(BOT_PROFILES.map(bot => bot.skill)).size >= 10);
});
test('chaque profil possède des paramètres de moteur bornés', () => {
  for (const bot of BOT_PROFILES) {
    assert.ok(bot.skill >= 0 && bot.skill <= 20);
    assert.ok(bot.depth >= 5 && bot.depth <= 14);
    assert.ok(bot.variety >= 1 && bot.variety <= 4);
  }
});
