import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAccess } from '../site/plans.js';
import { isAdminUser } from '../netlify/lib/http.mjs';

const DAY = 86400000, now = Date.UTC(2026, 11, 23);

test('7-day trial: active before day 7, closed after', () => {
  const a = resolveAccess({ createdAt: now - 6 * DAY, now });
  assert.equal(a.trial, true); assert.equal(a.paid, false); assert.equal(a.maxProfiles, 20);
  assert.equal(resolveAccess({ createdAt: now - 7 * DAY, now }).active, false);
});

test('no trial for an account that already had a plan', () => {
  assert.equal(resolveAccess({ createdAt: now - DAY, subscription: { plan: 'basic', status: 'active', expiresAt: now - 1 }, now }).active, false);
});

test('admin access requires a verified e-mail', () => {
  const env = { ADMIN_EMAILS: 'a@b.co' };
  assert.equal(isAdminUser({ email: 'a@b.co', email_verified: false }, env), false);
  assert.equal(isAdminUser({ email: 'a@b.co', email_verified: true }, env), true);
});
