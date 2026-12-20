import { FieldValue, FieldPath, Timestamp } from 'firebase-admin/firestore';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendMail, profileCtx, unsubscribeUrl } from '../lib/mailer.mjs';

// Job quotidien UTC. N'envoie qu'aux personnes ayant explicitement accepté le marketing.
export const config = { schedule: '0 10 * * *' };
const PAGE_SIZE = 500;
const MAX_SEND = 300;
const DAY = 86400000;

export default async () => {
  const env = process.env;
  try {
    if (!(env.SITE_URL || env.URL)) throw new Error('SITE_URL is required for marketing links.');
    if (!env.MARKETING_UNSUBSCRIBE_SECRET) throw new Error('MARKETING_UNSUBSCRIBE_SECRET is required.');
    const { db } = adminServices(env);
    const stateRef = db.collection('systemJobs').doc('weekly-marketing');
    const state = (await stateRef.get()).data() || {};
    const cursor = String(state.lastUserId || '');
    let query = db.collection('users').orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    let snap = await query.get();
    // Repart du début uniquement à la fin réelle de la collection.
    if (snap.empty && cursor) {
      snap = await db.collection('users').orderBy(FieldPath.documentId()).limit(PAGE_SIZE).get();
    }
    let sent = 0, skipped = 0, failed = 0, lastUserId = '';
    const now = Date.now();
    for (const userDoc of snap.docs) {
      if (sent >= MAX_SEND) break;
      lastUserId = userDoc.id;
      const user = userDoc.data(), settings = user.settings || {}, sub = user.subscription || {};
      if (settings.marketingConsent !== true) { skipped++; continue; }
      const active = ['basic', 'premium'].includes(sub.plan) && sub.status === 'active' && (!sub.expiresAt?.toMillis || sub.expiresAt.toMillis() > now);
      if (active) { skipped++; continue; }
      const last = user.marketingLastSentAt?.toMillis?.() || 0;
      if (last && now - last < 7 * DAY) { skipped++; continue; }
      const email = String(user.email || '').trim();
      if (!email) { skipped++; continue; }
      const base = String(env.SITE_URL || env.URL).replace(/\/+$/, '');
      try {
        await sendMail('upgrade', profileCtx(user, { to: email, base, unsubscribe: unsubscribeUrl(userDoc.id, env) }), env);
        await userDoc.ref.set({ marketingLastSentAt: Timestamp.now(), marketingLastSentType: 'weekly-upgrade', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        sent++;
      } catch (error) { failed++; console.error('weekly-marketing send', userDoc.id, error.message); }
    }
    const reachedEnd = snap.docs.length < PAGE_SIZE && lastUserId === snap.docs.at(-1)?.id;
    await stateRef.set({ lastUserId: reachedEnd ? '' : lastUserId, updatedAt: FieldValue.serverTimestamp(), lastRunAt: FieldValue.serverTimestamp() }, { merge: true });
    console.log('weekly-marketing complete', { sent, skipped, failed, lastUserId, reachedEnd });
  } catch (error) { if (error instanceof ConfigError) console.error(error.message); else console.error('weekly-marketing', error); }
};
