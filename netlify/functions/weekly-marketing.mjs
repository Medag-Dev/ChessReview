import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendEmail, unsubscribeUrl } from '../lib/sendpulse.mjs';

// Daily UTC job; the per-user timestamp enforces a maximum of one promotional email every 7 days.
export const config = { schedule: '0 10 * * *' };
export default async () => {
  const env = process.env;
  try {
    if (!(env.SITE_URL || env.URL)) throw new Error('SITE_URL is required for marketing links.');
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
      if (settings.marketingConsent !== true) { skipped++; continue; }
      const active = ['basic', 'premium'].includes(sub.plan) && sub.status === 'active' && (!sub.expiresAt?.toMillis || sub.expiresAt.toMillis() > now);
      if (active) { skipped++; continue; }
      const last = user.marketingLastSentAt?.toMillis?.() || 0;
      if (last && now - last < 7 * 86400000) { skipped++; continue; }
      const email = String(user.email || '').trim();
      if (!email) { skipped++; continue; }
      const lang = settings.lang === 'en' ? 'en' : 'fr';
      const name = user.displayName || email.split('@')[0];
      const content = lang === 'en'
        ? { subject: 'Your next chess improvement starts with ChessReview', title: 'Ready to level up?', intro: 'Your ChessReview space is waiting. Review your games, discover your recurring mistakes and unlock Premium tools such as animated PGN-to-MP4 exports.', cta: 'Explore Premium', footer: 'You receive this email because you opted in to ChessReview updates. You can unsubscribe at any time.' }
        : { subject: 'Prêt à passer au niveau supérieur ?', title: 'Tes progrès commencent ici.', intro: 'Ton espace ChessReview t’attend. Analyse tes parties, repère tes erreurs récurrentes et découvre les outils Premium, dont l’export animé de PGN en vidéo MP4.', cta: 'Découvrir Premium', footer: 'Tu reçois cet e-mail car tu as accepté les nouveautés ChessReview. Tu peux te désabonner à tout moment.' };
      const templateData = { name, title: content.title, intro: content.intro, cta: content.cta, url: `${String(env.SITE_URL || env.URL).replace(/\/+$/, '')}/#settings`, footer: content.footer, theme: user.theme || 'dark', boardStyle: settings.boardStyle || 'green', lang, unsubscribe: unsubscribeUrl(userDoc.id, env) };
      try {
        await sendEmail({ to: email, name, subject: content.subject, templateData, text: content.intro }, env);
        await userDoc.ref.set({ marketingLastSentAt: Timestamp.now(), marketingLastSentType: 'weekly-upgrade', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        sent++;
      } catch (error) { failed++; console.error('weekly-marketing send', userDoc.id, error.message); }
    }
    if (lastUserId) await stateRef.set({ lastUserId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    console.log('weekly-marketing complete', { sent, skipped, failed, lastUserId });
  } catch (error) { if (error instanceof ConfigError) console.error(error.message); else console.error('weekly-marketing', error); }
};
