import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendMail, profileCtx, unsubscribeUrl } from '../lib/mailer.mjs';

// Daily UTC job; the per-user timestamp enforces a maximum of one promotional email every 7 days.
export const config = { schedule: '0 10 * * *' };
export default async () => {
  const env = process.env;
  try {
    if (!(env.SITE_URL || env.URL)) throw new Error('SITE_URL is required for marketing links.');
    if (!env.MARKETING_UNSUBSCRIBE_SECRET) throw new Error('MARKETING_UNSUBSCRIBE_SECRET is required for marketing sends.');
    const { db } = adminServices(env);
    const stateRef = db.collection('systemJobs').doc('weekly-marketing');
    const stateSnap = await stateRef.get();
    let cursorDoc = null;
    if (stateSnap.exists && stateSnap.data().lastUserId) cursorDoc = await db.collection('users').doc(stateSnap.data().lastUserId).get().catch(() => null);
    let q = db.collection('users').orderBy('createdAt', 'desc').limit(500);
    if (cursorDoc?.exists) q = q.startAfter(cursorDoc);
    let snap = await q.get();
    if (snap.empty && cursorDoc?.exists) snap = await db.collection('users').orderBy('createdAt', 'desc').limit(500).get();

    let sent = 0, skipped = 0, failed = 0, lastUserId = '';
    const now = Date.now();
    for (const userDoc of snap.docs) {
      if (sent >= 300) break;
      lastUserId = userDoc.id;
      const user = userDoc.data(), settings = user.settings || {}, sub = user.subscription || {};
      if (settings.marketingConsent !== true) { skipped++; continue; } // consentement explicite obligatoire
      const active = ['basic', 'premium'].includes(sub.plan) && sub.status === 'active' && (!sub.expiresAt?.toMillis || sub.expiresAt.toMillis() > now);
      if (active) { skipped++; continue; }
      const last = user.marketingLastSentAt?.toMillis?.() || 0;
      if (last && now - last < 7 * 86400000) { skipped++; continue; }
      const email = String(user.email || '').trim();
      if (!email) { skipped++; continue; }
      const base = String(env.SITE_URL || env.URL).replace(/\/+$/, '');
      try {
        await sendMail('upgrade', profileCtx(user, { to: email, base, unsubscribe: unsubscribeUrl(userDoc.id, env) }), env);
        await userDoc.ref.set({ marketingLastSentAt: Timestamp.now(), marketingLastSentType: 'weekly-upgrade', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        sent++;
      } catch (error) { failed++; console.error('weekly-marketing send', userDoc.id, error.message); }
    }
    if (lastUserId) await stateRef.set({ lastUserId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    console.log('weekly-marketing complete', { sent, skipped, failed, lastUserId });
  } catch (error) { if (error instanceof ConfigError) console.error(error.message); else console.error('weekly-marketing', error); }
};
