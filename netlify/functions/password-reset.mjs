// POST /.netlify/functions/password-reset  { email, lang? }
// Envoie l'e-mail de réinitialisation de mot de passe aux couleurs de ChessAnalyx, dans la langue du compte.
// Réponse volontairement identique (200) que le compte existe ou non, pour ne pas révéler les adresses inscrites.
import { FieldValue } from 'firebase-admin/firestore';
import { json, originAllowed, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendMail, profileCtx, mailConfigured } from '../lib/mailer.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default async (req) => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const requestedLang = body.lang === 'en' ? 'en' : body.lang === 'fr' ? 'fr' : '';
  if (!EMAIL_RE.test(email)) return json(400, { error: 'Adresse e-mail invalide.' });
  if (!mailConfigured(env)) return json(503, { error: 'L’envoi d’e-mails n’est pas configuré.' });

  try {
    const { auth, db } = adminServices(env);
    let user;
    try { user = await auth.getUserByEmail(email); }
    catch { return json(200, { ok: true }); } // compte inexistant : réponse neutre
    if (user.disabled) return json(200, { ok: true });

    // Limite anti-abus : un seul e-mail de réinitialisation par compte toutes les 60 secondes.
    const throttleRef = db.collection('passwordResetThrottle').doc(user.uid);
    const allowed = await db.runTransaction(async tx => {
      const snap = await tx.get(throttleRef);
      const last = snap.exists ? (snap.data().lastSentAt?.toMillis?.() || 0) : 0;
      if (Date.now() - last < 60_000) return false;
      tx.set(throttleRef, { lastSentAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return true;
    });
    if (!allowed) return json(200, { ok: true });

    const profileSnap = await db.collection('users').doc(user.uid).get();
    const profile = profileSnap.exists ? profileSnap.data() : {};
    const lang = profile.settings?.lang === 'en' ? 'en' : profile.settings?.lang === 'fr' ? 'fr' : (requestedLang || 'fr');
    const base = siteBase(env, req);
    const link = await auth.generatePasswordResetLink(email, { url: `${base}/`, handleCodeInApp: false });
    await sendMail('password_reset', profileCtx(profile, {
      to: email, name: profile.displayName || user.displayName || email.split('@')[0], lang, base, link,
      preheader: lang === 'en' ? 'Choose a new password for your ChessAnalyx account.' : 'Choisis un nouveau mot de passe pour ton compte ChessAnalyx.'
    }), env);
    return json(200, { ok: true });
  } catch (e) {
    if (e instanceof ConfigError) return json(503, { error: 'Service d’e-mails momentanément indisponible.' });
    console.error('password-reset', e);
    return json(500, { error: 'Envoi momentanément impossible. Réessaie dans un instant.' });
  }
};
