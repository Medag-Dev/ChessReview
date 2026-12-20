import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed, siteBase, isAdminEmail } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { buildMail, sendMail, profileCtx, unsubscribeUrl } from '../lib/mailer.mjs';
import { configProblem } from '../lib/provider.mjs';

// POST /.netlify/functions/admin-announce  (réservé à ADMIN_EMAILS)
//  { action:'preview'|'test'|'send', kind:'announcement'|'promotion', subject, title, message, cta, url, code, validUntil, audience:'consented_all'|'consented_free'|'consented_paid', annId, cursor }
// 'send' traite 25 comptes par appel (limite de temps Netlify) ; l'interface rappelle avec `nextCursor` jusqu'à `done`.
const PAGE = 25, PARALLEL = 5;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const item = items[i++]; await fn(item); } }));
}

export default async req => {
  const env = process.env;
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req, env)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices(env);
    const token = bearerToken(req); if (!token) return json(401, { error: 'Connexion requise.' });
    let decoded; try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    if (!isAdminEmail(decoded.email, env)) return json(403, { error: 'Accès administrateur refusé.' });

    const b = await req.json().catch(() => ({}));
    const action = String(b.action || '');
    const base = siteBase(env, req);
    const kind = b.kind === 'promotion' ? 'promotion' : 'announcement';
    const validUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(b.validUntil || '')) ? String(b.validUntil) : '';
    const c = { subject: clip(b.subject, 150), title: clip(b.title, 120), message: clip(b.message, 4000), cta: clip(b.cta, 40), url: clip(b.url, 500), code: clip(b.code, 40), validUntil };
    if (!['preview', 'test', 'send'].includes(action)) return json(400, { error: 'Action inconnue.' });
    if (!c.subject || !c.title || !c.message) return json(400, { error: 'Objet, titre et message sont obligatoires.' });
    if (c.url) { if (c.url.startsWith('/')) c.url = base + c.url; if (!/^https:\/\//i.test(c.url)) return json(400, { error: 'Le lien du bouton doit commencer par https:// (ou /).' }); }
    if (c.url && !c.cta) c.cta = 'Ouvrir ChessReview';
    if (!c.url) c.cta = '';

    if (action === 'preview') {
      const m = buildMail(kind, { ...c, name: 'Joueur', lang: 'fr', base, unsubscribe: unsubscribeUrl('apercu', env) || '#' });
      return json(200, { subject: m.subject, html: m.html });
    }
    const problem = configProblem(env);
    if (problem) return json(503, { error: problem });

    if (action === 'test') {
      const snap = await db.collection('users').doc(decoded.uid).get();
      try { await sendMail(kind, profileCtx(snap.exists ? snap.data() : {}, { ...c, to: decoded.email, base, unsubscribe: unsubscribeUrl(decoded.uid, env) }), env); }
      catch (e) { return json(502, { error: 'Envoi du test impossible : ' + String(e.message).slice(0, 220) }); }
      return json(200, { ok: true, to: decoded.email });
    }

    // action === 'send'
    const annId = String(b.annId || '');
    if (!/^[a-z0-9]{8,40}$/.test(annId)) return json(400, { error: 'Identifiant d’annonce invalide.' });
    const audience = ['consented_all', 'consented_free', 'consented_paid'].includes(b.audience) ? b.audience : 'consented_all';
    const cursor = clip(b.cursor, 4000) || undefined;
    const page = await auth.listUsers(PAGE, cursor);
    const docs = page.users.length ? await db.getAll(...page.users.map(u => db.collection('users').doc(u.uid))) : [];
    const profiles = new Map(docs.map(d => [d.id, d.exists ? d.data() : {}]));
    const now = Date.now();
    let sent = 0, skipped = 0, failed = 0;
    const errors = [];
    const targets = [];
    for (const u of page.users) {
      const p = profiles.get(u.uid) || {}, sub = p.subscription || {};
      const paid = ['basic', 'premium'].includes(sub.plan) && sub.status === 'active' && (!sub.expiresAt?.toMillis || sub.expiresAt.toMillis() > now);
      const consent = p.settings?.marketingConsent === true;
      if (!u.email || u.disabled || !consent || (audience === 'consented_free' && paid) || (audience === 'consented_paid' && !paid)) { skipped++; continue; }
      targets.push({ u, p });
    }
    await pool(targets, PARALLEL, async ({ u, p }) => {
      const ev = db.collection('emailEvents').doc(`${annId}_${u.uid}`);
      const claimed = await db.runTransaction(async tx => {
        const snap = await tx.get(ev), current = snap.exists ? snap.data() : {};
        if (current.status === 'sent') return false;
        const stamp = current.updatedAt?.toMillis?.() || current.createdAt?.toMillis?.() || 0;
        if (current.status === 'sending' && Date.now() - stamp < 10 * 60 * 1000) return false;
        tx.set(ev, { uid: u.uid, event: kind, annId, status: 'sending', attempts: Number(current.attempts || 0) + 1, createdAt: current.createdAt || FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        return true;
      });
      if (!claimed) { skipped++; return; }
      try {
        await sendMail(kind, profileCtx(p, { ...c, to: u.email, base, unsubscribe: unsubscribeUrl(u.uid, env) }), env);
        await ev.set({ status: 'sent', sentAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), error: FieldValue.delete() }, { merge: true }); sent++;
      } catch (e) {
        failed++; if (errors.length < 3) errors.push(String(e.message).slice(0, 160));
        await ev.set({ status: 'failed', error: String(e.message).slice(0, 250), updatedAt: FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
      }
    });
    await db.collection('announcements').doc(annId).set({ kind, subject: c.subject, title: c.title, audience, consentRequired: true, by: decoded.email, updatedAt: FieldValue.serverTimestamp(), sent: FieldValue.increment(sent), failed: FieldValue.increment(failed), skipped: FieldValue.increment(skipped) }, { merge: true });
    return json(200, { sent, failed, skipped, errors, nextCursor: page.pageToken || null, done: !page.pageToken });
  } catch (e) {
    if (e instanceof ConfigError) return json(503, { error: e.message });
    console.error('admin-announce', e);
    return json(500, { error: 'Annonce impossible : ' + String(e.message).slice(0, 160) });
  }
};
