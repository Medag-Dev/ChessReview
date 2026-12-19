import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed, siteBase, isAdminEmail } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendEmail, mailConfigured } from '../lib/sendpulse.mjs';

// POST /.netlify/functions/admin-subscription  (Authorization: Bearer <Firebase ID token>, réservé à ADMIN_EMAILS)
// Attribue (ou retire) un abonnement et envoie un e-mail SendPulse à l'utilisateur. Le résultat de l'e-mail est renvoyé.
export default async req => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices(env);
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    if (!isAdminEmail(decoded.email, env)) return json(403, { error: 'Accès administrateur refusé.' });

    const body = await req.json().catch(() => ({}));
    const uid = String(body.uid || '');
    const plan = String(body.plan || '');
    const days = Math.max(1, Math.min(3650, Math.floor(Number(body.days)) || 30));
    if (!/^[A-Za-z0-9_-]{10,150}$/.test(uid) || !['basic', 'premium', 'free'].includes(plan)) return json(400, { error: 'Utilisateur ou offre invalide.' });

    const ref = db.collection('users').doc(uid);
    let authUser;
    try { authUser = await auth.getUser(uid); } catch { return json(404, { error: 'Utilisateur introuvable.' }); }
    let snap = await ref.get();
    if (!snap.exists) {
      // Compte sans profil Firestore (jamais ouvert l'app) : on crée le profil minimal, sans toucher aux règles.
      await ref.set({ email: authUser.email || '', displayName: authUser.displayName || (authUser.email || '').split('@')[0], createdAt: Timestamp.fromDate(new Date(authUser.metadata.creationTime || Date.now())) }, { merge: true });
      snap = await ref.get();
    }

    if (plan === 'free') {
      await ref.set({ subscription: FieldValue.delete(), subscriptionAdminUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
    } else {
      await ref.set({ subscription: { plan, status: 'active', provider: 'admin', complimentary: true, grantedBy: decoded.email, activatedAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + days * 86400000), period: 'manual' }, subscriptionAdminUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }

    // E-mail à l'utilisateur (attribution ET retrait). Un échec d'e-mail n'annule jamais l'abonnement.
    let email = { sent: false, reason: '' };
    if (!mailConfigured(env)) {
      email.reason = 'SendPulse non configuré (SENDPULSE_FROM_EMAIL et SENDPULSE_API_KEY, ou CLIENT_ID + CLIENT_SECRET, manquants dans Netlify).';
    } else {
      try {
        const profile = snap.data();
        const to = authUser.email || profile.email;
        if (!to) throw new Error('Cet utilisateur n’a pas d’adresse e-mail.');
        const lang = profile.settings?.lang === 'en' ? 'en' : 'fr';
        const name = profile.displayName || to.split('@')[0];
        const granted = plan !== 'free';
        const title = granted
          ? (lang === 'en' ? 'A complimentary ChessReview plan was granted' : 'Un abonnement ChessReview vous est offert')
          : (lang === 'en' ? 'Your ChessReview plan was updated' : 'Votre abonnement ChessReview a été modifié');
        const intro = granted
          ? (lang === 'en' ? `An administrator granted you ${plan} access for ${days} days.` : `Un administrateur vous a offert l’accès ${plan} pendant ${days} jours.`)
          : (lang === 'en' ? 'Your complimentary plan has ended. You can subscribe any time from your workspace.' : 'Votre accès offert est terminé. Vous pouvez vous abonner à tout moment depuis votre espace.');
        await sendEmail({ to, name, subject: title, templateData: { name, title, intro, cta: lang === 'en' ? 'Open ChessReview' : 'Ouvrir ChessReview', url: `${siteBase(env, req)}/#settings`, theme: profile.theme || 'dark', boardStyle: profile.settings?.boardStyle || 'green', lang }, text: intro }, env);
        email = { sent: true, reason: '' };
      } catch (mailError) {
        console.error('Admin grant email failed:', mailError.message);
        email.reason = String(mailError.message).slice(0, 200);
      }
    }
    return json(200, { ok: true, uid, plan, days, emailSent: email.sent, emailError: email.reason });
  } catch (e) {
    if (e instanceof ConfigError) return json(503, { error: 'Firebase Admin non configuré.' });
    console.error('admin-subscription', e);
    return json(500, { error: 'Attribution impossible.' });
  }
};
