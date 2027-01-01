import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendMail, profileCtx } from '../lib/mailer.mjs';
import { configProblem } from '../lib/provider.mjs';

// POST /.netlify/functions/sendpulse-event  { event: 'welcome' }  — e-mail de bienvenue, une seule fois par compte.
export default async req => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, process.env)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices();
    const token = bearerToken(req); if (!token) return json(401, { error: 'Connexion requise.' });
    let decoded; try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    if (!decoded.email) return json(400, { error: 'Adresse e-mail manquante.' });
    const body = await req.json().catch(() => ({})); if (body.event !== 'welcome') return json(400, { error: 'Événement non pris en charge.' });
    if (configProblem(process.env)) return json(503, { error: configProblem(process.env) });
    const ref = db.collection('emailEvents').doc(`${decoded.uid}_welcome`);
    const claimed = await db.runTransaction(async tx => { const snap = await tx.get(ref); if (snap.exists && ['sent', 'sending'].includes(snap.data().status)) return false; tx.set(ref, { uid: decoded.uid, event: 'welcome', status: 'sending', createdAt: FieldValue.serverTimestamp() }, { merge: true }); return true; });
    if (!claimed) return json(200, { ok: true, duplicate: true });
    const userSnap = await db.collection('users').doc(decoded.uid).get(); const profile = userSnap.exists ? userSnap.data() : {};
    try {
      await sendMail('welcome', profileCtx(profile, { to: decoded.email, base: siteBase(process.env, req) }));
      await ref.set({ status: 'sent', sentAt: FieldValue.serverTimestamp() }, { merge: true });
      return json(200, { ok: true });
    } catch (e) {
      await ref.set({ status: 'failed', error: String(e.message).slice(0, 300), failedAt: FieldValue.serverTimestamp() }, { merge: true });
      console.error('welcome email', e.message);
      return json(502, { error: 'E-mail de bienvenue non envoyé.' });
    }
  } catch (e) { if (e instanceof ConfigError) return json(503, { error: 'Firebase Admin non configuré.' }); console.error('sendpulse-event', e); return json(500, { error: 'Impossible d’envoyer cet e-mail.' }); }
};
