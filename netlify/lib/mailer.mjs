// E-mails ChessAnalyx : un message adapté à chaque situation (bienvenue, paiement, abonnement offert, annonce…).
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { emailHtml, emailText, unsubscribeUrl } from './sendpulse.mjs';
import { deliver, mailConfigured } from './provider.mjs';

const PLAN = { basic: 'Basic', premium: 'Premium' };
const planLabel = p => PLAN[p] || String(p || '');
const dateLabel = (ms, lang) => { try { return new Date(ms).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return ''; } };
const millis = v => (v?.toMillis ? v.toMillis() : (typeof v === 'number' ? v : Date.parse(v) || 0));

// kind : welcome | password_reset | payment_success | payment_failed | subscription_granted | subscription_removed | upgrade | announcement | promotion
export function buildMail(kind, c = {}) {
  const lang = c.lang === 'en' ? 'en' : 'fr', fr = lang === 'fr';
  const base = String(c.base || '').replace(/\/+$/, '');
  const plan = planLabel(c.plan);
  const exp = c.expiresAt ? dateLabel(millis(c.expiresAt), lang) : '';
  const period = c.period === 'annual' ? (fr ? 'Annuel' : 'Yearly') : (fr ? 'Mensuel' : 'Monthly');
  const T = {
    welcome: { subject: fr ? 'Bienvenue sur ChessAnalyx' : 'Welcome to ChessAnalyx', badge: fr ? 'Bienvenue' : 'Welcome', icon: '♞', tone: 'info', title: fr ? 'Bienvenue sur ChessAnalyx' : 'Welcome to ChessAnalyx', intro: fr ? 'Ton espace d’analyse est prêt.\n\nConnecte ton profil Chess.com ou Lichess, importe tes parties et laisse le moteur te montrer où tu progresses vraiment.' : 'Your analysis workspace is ready.\n\nConnect your Chess.com or Lichess profile, import your games and let the engine show you where you really improve.', cta: fr ? 'Ouvrir mon espace' : 'Open my workspace', url: `${base}/` },
    password_reset: { subject: fr ? 'Réinitialise ton mot de passe ChessAnalyx' : 'Reset your ChessAnalyx password', badge: fr ? 'Sécurité du compte' : 'Account security', icon: '✦', tone: 'info', title: fr ? 'Choisis un nouveau mot de passe' : 'Choose a new password', intro: fr ? 'Tu as demandé à réinitialiser le mot de passe de ton compte ChessAnalyx.\n\nClique sur le bouton ci-dessous pour choisir un nouveau mot de passe. Ce lien personnel est valable 1 heure et ne peut être utilisé qu’une seule fois.' : 'You asked to reset the password of your ChessAnalyx account.\n\nClick the button below to choose a new password. This personal link is valid for 1 hour and can only be used once.', cta: fr ? 'Choisir un nouveau mot de passe' : 'Choose a new password', url: c.link || '', note: fr ? 'Si tu n’es pas à l’origine de cette demande, ignore simplement cet e-mail : ton mot de passe actuel reste inchangé.' : 'If you did not request this, simply ignore this email: your current password stays unchanged.', preheader: c.preheader || '' },
    payment_success: { subject: fr ? `Paiement confirmé · ChessAnalyx ${plan}` : `Payment confirmed · ChessAnalyx ${plan}`, badge: fr ? 'Paiement confirmé' : 'Payment confirmed', icon: '✓', tone: 'success', title: fr ? 'Merci, ton paiement est confirmé' : 'Thank you, your payment is confirmed', intro: fr ? `Ton abonnement ${plan} est actif dès maintenant. Toutes les fonctionnalités de ton offre sont débloquées.` : `Your ${plan} subscription is active right now. All the features of your plan are unlocked.`, details: [{ label: fr ? 'Offre' : 'Plan', value: plan }, { label: fr ? 'Formule' : 'Billing', value: period }, { label: fr ? 'Valable jusqu’au' : 'Valid until', value: exp }], cta: fr ? 'Ouvrir ChessAnalyx' : 'Open ChessAnalyx', url: `${base}/`, note: fr ? 'Conserve cet e-mail comme confirmation de ton achat.' : 'Keep this email as your purchase confirmation.' },
    payment_failed: { subject: fr ? 'Ton paiement ChessAnalyx n’a pas abouti' : 'Your ChessAnalyx payment did not go through', badge: fr ? 'Paiement non abouti' : 'Payment failed', icon: '!', tone: 'warning', title: fr ? 'Ton paiement n’a pas abouti' : 'Your payment did not go through', intro: fr ? 'Le prestataire de paiement nous indique que la transaction a été refusée. Aucun montant ne devrait être débité.\n\nTu peux réessayer en quelques secondes avec le même moyen de paiement ou un autre.' : 'The payment provider told us the transaction was declined. You should not have been charged.\n\nYou can try again in a few seconds with the same or another payment method.', details: plan ? [{ label: fr ? 'Offre' : 'Plan', value: plan }] : [], cta: fr ? 'Réessayer le paiement' : 'Try again', url: `${base}/#settings` },
    subscription_granted: { subject: fr ? `Un accès ${plan} t’a été offert` : `A ${plan} access was granted to you`, badge: fr ? 'Abonnement offert' : 'Complimentary plan', icon: '★', tone: 'success', title: fr ? `Ton accès ${plan} est activé` : `Your ${plan} access is active`, intro: fr ? 'Bonne nouvelle : l’équipe ChessAnalyx vient de t’offrir un abonnement. Il est actif immédiatement, sans aucun paiement.' : 'Good news: the ChessAnalyx team just granted you a plan. It is active immediately, at no cost.', details: [{ label: fr ? 'Offre' : 'Plan', value: plan }, { label: fr ? 'Durée offerte' : 'Duration', value: c.days ? `${c.days} ${fr ? 'jours' : 'days'}` : '' }, { label: fr ? 'Valable jusqu’au' : 'Valid until', value: exp }], cta: fr ? 'Profiter de mon accès' : 'Enjoy my access', url: `${base}/` },
    subscription_removed: { subject: fr ? 'Ton abonnement ChessAnalyx a été modifié' : 'Your ChessAnalyx plan was updated', badge: fr ? 'Abonnement modifié' : 'Plan updated', icon: 'ℹ', tone: 'info', title: fr ? 'Ton accès offert est terminé' : 'Your complimentary access has ended', intro: fr ? 'Ton abonnement offert a pris fin et ton compte repasse à l’offre gratuite. Tes analyses et tes parties restent bien sûr disponibles.\n\nTu peux retrouver toutes les fonctionnalités à tout moment en t’abonnant.' : 'Your complimentary plan has ended and your account is back on the free plan. Your analyses and games remain available.\n\nYou can get all features back at any time by subscribing.', cta: fr ? 'Voir les offres' : 'See plans', url: `${base}/#settings` },
    upgrade: { subject: fr ? 'Prêt à passer au niveau supérieur ?' : 'Ready to level up?', badge: fr ? 'Nouveautés' : 'What’s new', icon: '♛', tone: 'promo', title: fr ? 'Tes progrès commencent ici' : 'Your progress starts here', intro: fr ? 'Ton espace ChessAnalyx t’attend.\n\nAnalyse tes parties, repère tes erreurs récurrentes et découvre les outils Premium, dont l’export animé de PGN en vidéo MP4.' : 'Your ChessAnalyx space is waiting.\n\nReview your games, spot your recurring mistakes and discover Premium tools such as animated PGN-to-MP4 export.', cta: fr ? 'Découvrir les offres' : 'Explore plans', url: `${base}/#settings`, promo: true },
    promotion: { subject: c.subject, badge: fr ? 'Offre spéciale' : 'Special offer', icon: '%', tone: 'promo', title: c.title, intro: c.message, details: [{ label: fr ? 'Code promo' : 'Promo code', value: c.code }, { label: fr ? 'Valable jusqu’au' : 'Valid until', value: c.validUntil ? dateLabel(Date.parse(c.validUntil), lang) : '' }], cta: c.cta, url: c.url || '', promo: true },
    announcement: { subject: c.subject, badge: fr ? 'Annonce' : 'Announcement', icon: '♛', tone: 'promo', title: c.title, intro: c.message, cta: c.cta, url: c.url || '', promo: true }
  }[kind];
  if (!T) throw new Error(`Type d’e-mail inconnu : ${kind}`);
  const unsub = T.promo ? (c.unsubscribe || '') : '';
  const logoUrl = /^https:\/\//.test(base) ? `${base}/images/email/logo-mark.png` : '';
  const data = { name: c.name || (fr ? 'Joueur' : 'Player'), logoUrl, title: T.title, intro: T.intro, details: (T.details || []).filter(d => d.value), badge: T.badge, icon: T.icon, tone: T.tone, preheader: c.preheader || T.preheader || '', cta: T.cta, url: T.url, note: T.note || '', theme: c.theme || 'dark', boardStyle: c.boardStyle || 'green', lang, unsubscribe: unsub, footer: T.promo ? (fr ? 'Tu reçois cet e-mail car tu as un compte ChessAnalyx et tu as accepté de recevoir nos actualités et offres.' : 'You receive this email because you have a ChessAnalyx account and agreed to receive our news and offers.') : '' };
  return { subject: T.subject, data, html: emailHtml(data), text: emailText(data) };
}

const PROMO_KINDS = new Set(['upgrade', 'announcement', 'promotion']);
export async function sendMail(kind, c, env = process.env) {
  const m = buildMail(kind, c);
  const promo = PROMO_KINDS.has(kind);
  return deliver({ to: c.to, name: c.name, subject: m.subject, html: m.html, text: m.text, category: promo ? 'promotional' : 'transactional', unsubscribeUrl: promo ? (c.unsubscribe || '') : '', tag: kind }, env);
}

const profileCtx = (profile = {}, extra = {}) => ({ name: profile.displayName || String(extra.to || '').split('@')[0], lang: profile.settings?.lang === 'en' ? 'en' : 'fr', theme: profile.theme || 'dark', boardStyle: profile.settings?.boardStyle || 'green', ...extra });
export { profileCtx, mailConfigured, unsubscribeUrl };

// Après un paiement Maketou : e-mail « paiement confirmé » ou « paiement non abouti », une seule fois par panier.
export async function notifyPaymentOutcome({ db, auth, cartId, outcome, env = process.env, base }) {
  if (!['activated', 'payment_failed'].includes(outcome) || !mailConfigured(env)) return;
  const evRef = db.collection('emailEvents').doc(`${cartId}_${outcome}`);
  try { await evRef.create({ cartId, event: outcome, status: 'sending', createdAt: FieldValue.serverTimestamp() }); } catch { return; } // déjà envoyé
  try {
    const p = (await db.collection('maketouPendingPayments').doc(cartId).get()).data() || {};
    const uSnap = await db.collection('users').doc(p.userId).get();
    const profile = uSnap.exists ? uSnap.data() : {};
    let to = p.email || profile.email || '';
    if (!to && p.userId) to = (await auth.getUser(p.userId)).email || '';
    if (!to) throw new Error('Adresse e-mail introuvable.');
    const sub = profile.subscription || {};
    await sendMail(outcome === 'activated' ? 'payment_success' : 'payment_failed', profileCtx(profile, { to, base, plan: p.plan, period: p.period || sub.period, expiresAt: sub.expiresAt }), env);
    await evRef.set({ status: 'sent', sentAt: FieldValue.serverTimestamp() }, { merge: true });
  } catch (e) {
    console.error('payment email', e.message);
    await evRef.set({ status: 'failed', error: String(e.message).slice(0, 300) }, { merge: true }).catch(() => {});
  }
}
