// ChessAnalyx — essai gratuit de 7 jours (accès Premium), puis offres payantes.
const DAY_MS = 24 * 60 * 60 * 1000;

// Essai gratuit, compté à partir de users/{uid}.createdAt (horodatage serveur, non modifiable).
// Si la durée change, change aussi « duration.value(7, 'd') » dans firestore.rules.
export const TRIAL_DAYS = 7;
export const TRIAL_PLAN = 'premium';

export const PLANS = {
  basic:   { id: 'basic',   label: 'Basic',   maxProfiles: 10 },
  premium: { id: 'premium', label: 'Premium', maxProfiles: 20 }
};

// Tous les prix publics sont affichés en dollars US (USD).
// Les produits Maketou doivent être configurés dans la même devise (USD).
export const PLAN_PRICES = {
  monthly: {
    basic:   { main: '$1.70', old: '$4.25', unit: '/ mois', save: '−60 %' },
    premium: { main: '$3.40', old: '$8.50', unit: '/ mois', save: '−60 %' }
  },
  annual: {
    basic:   { main: '$10.20', old: '$20.40', unit: '/ an', save: '−50 %' },
    premium: { main: '$20.40', old: '$40.80', unit: '/ an', save: '−50 %' }
  }
};
export const PLAN_DAYS = { monthly: 30, annual: 365 };
export const PLAN_USD_AMOUNTS = {
  monthly: { basic: 1.7, premium: 3.4 },
  annual:  { basic: 10.2, premium: 20.4 }
};
export const PLAN_FEATURES = {
  basic: [
    'Bilans de parties illimités',
    'Accès au convertisseur PGN',
    'Jusqu’à 10 profils de joueurs',
    'Publicités dans l’application'
  ],
  premium: [
    'Bilans de parties illimités',
    'Convertisseur PGN illimité',
    'Jusqu’à 20 profils de joueurs',
    'Aucune publicité',
    'Exporteur PGN vers vidéo MP4 : parties animées prêtes à partager',
    'Export vidéo MP4 depuis chaque partie de la bibliothèque',
    'Toutes les fonctionnalités Basic'
  ]
};

const toMs = value => {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return value;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

export function resolveAccess({ subscription = null, createdAt = null, now = Date.now() }) {
  const paidPlan = PLANS[subscription?.plan] ? subscription.plan : null;
  const expiresMs = toMs(subscription?.expiresAt);
  const statusOk = !subscription?.status || subscription.status === 'active';
  if (paidPlan && statusOk && (expiresMs === null || expiresMs > now)) {
    return { plan: paidPlan, active: true, paid: true, maxProfiles: PLANS[paidPlan].maxProfiles, expiresAt: expiresMs, trialEndsAt: null, msLeft: expiresMs === null ? null : expiresMs - now };
  }
  const createdMs = toMs(createdAt);
  const trialEndsAt = createdMs === null ? null : createdMs + TRIAL_DAYS * DAY_MS;
  // L'essai ne concerne que les comptes qui n'ont jamais eu d'offre.
  if (!subscription?.plan && trialEndsAt !== null && trialEndsAt > now) {
    return { plan: TRIAL_PLAN, active: true, paid: false, trial: true, maxProfiles: PLANS[TRIAL_PLAN].maxProfiles, expiresAt: trialEndsAt, trialEndsAt, msLeft: trialEndsAt - now };
  }
  return { plan: 'expired', active: false, paid: false, maxProfiles: 0, expiresAt: expiresMs, trialEndsAt, msLeft: 0 };
}

export function formatTimeLeft(ms, lang = 'fr') {
  if (ms == null) return '';
  const minutes = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60), m = minutes % 60;
  if (lang === 'en') return d ? `${d}d ${h}h` : h ? `${h}h ${m}min` : `${m}min`;
  return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
