// Intégration Maketou — uniquement les endpoints et champs de la documentation officielle :
// https://docs-api.maketou.com/llms.txt
//  - POST https://api.maketou.net/api/v1/stores/cart/checkout
//  - GET  https://api.maketou.net/api/v1/stores/cart/{cartId}
//  - GET  https://api.maketou.net/api/v1/stores/cart/webhook-signing-key  (public)
import crypto from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';

export const MAKETOU_BASE = 'https://api.maketou.net/api/v1/stores/cart';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCartId = value => UUID.test(String(value || ''));

// JSON canonique décrit par Maketou : clés triées, sans espaces.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

// Vérifie l'en-tête X-Cart-Signature: t=<unix>,v1=<base64 Ed25519>. Rejette au-delà de 5 min (rejeu).
export function verifyCartSignature(body, header, publicKeyPem, nowMs = Date.now()) {
  const timestamp = String(header || '').match(/t=(\d+)/)?.[1];
  const signature = String(header || '').match(/v1=([^,]+)/)?.[1];
  if (!timestamp || !signature || !publicKeyPem) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - Number(timestamp)) > 300) return false;
  try {
    return crypto.verify(null, Buffer.from(`${timestamp}.${canonicalJson(body)}`),
      crypto.createPublicKey(publicKeyPem), Buffer.from(signature, 'base64'));
  } catch { return false; }
}

let cachedKey = null;
export function _resetKeyCache() { cachedKey = null; }
export async function getSigningKey(env = process.env, fetchImpl = fetch) {
  if (env.MAKETOU_WEBHOOK_PUBLIC_KEY) return env.MAKETOU_WEBHOOK_PUBLIC_KEY.replace(/\\n/g, '\n');
  if (cachedKey) return cachedKey;
  const res = await fetchImpl(`${MAKETOU_BASE}/webhook-signing-key`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`signing-key ${res.status}`);
  const data = await res.json();
  if (!data?.publicKey) throw new Error('signing-key vide');
  return (cachedKey = data.publicKey);
}

// Relit le panier chez Maketou (source de vérité). Gère un 429 avec Retry-After (1 nouvelle tentative).
export async function fetchCart(cartId, env = process.env, fetchImpl = fetch, sleep = ms => new Promise(r => setTimeout(r, ms))) {
  if (!isCartId(cartId)) throw Object.assign(new Error('cartId invalide'), { code: 'BAD_CART' });
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchImpl(`${MAKETOU_BASE}/${encodeURIComponent(cartId)}`, {
      headers: { Authorization: `Bearer ${env.MAKETOU_API_KEY}`, Accept: 'application/json' }
    });
    if (res.status === 429 && attempt === 0) {
      const wait = Math.min(5, Math.max(1, Number(res.headers.get('retry-after')) || 1));
      await sleep(wait * 1000); continue;
    }
    if (res.status === 404) throw Object.assign(new Error('Panier introuvable'), { code: 'CART_NOT_FOUND' });
    if (res.status === 429) throw Object.assign(new Error('Maketou limite les requêtes'), { code: 'RATE_LIMITED' });
    if (!res.ok) throw Object.assign(new Error(`Maketou ${res.status}`), { code: 'UPSTREAM' });
    return res.json();
  }
}

// Applique un panier relu chez Maketou. IDEMPOTENT : un même panier / paiement n'active l'accès qu'une fois,
// quel que soit le nombre de webhooks rejoués ou de vérifications manuelles.
// Retourne { outcome } parmi : activated | already_processed | pending | payment_failed | mismatch | unknown
export async function settleCart({ db, cartId, cart, env = process.env }) {
  const pendingRef = db.collection('maketouPendingPayments').doc(cartId);
  const days = (() => {
    const n = Number.parseInt(env.MAKETOU_SUBSCRIPTION_DAYS || '30', 10);
    return Number.isFinite(n) ? Math.min(366, Math.max(1, n)) : 30;
  })();

  return db.runTransaction(async tx => {
    const pendingSnap = await tx.get(pendingRef);
    if (!pendingSnap.exists) return { outcome: 'unknown' };
    const pending = pendingSnap.data();

    // L'utilisateur, l'offre et le panier doivent correspondre à ce que NOTRE serveur a créé.
    if (cart?.id !== cartId || cart?.meta?.userId !== pending.userId || cart?.meta?.plan !== pending.plan || (cart?.meta?.period || 'monthly') !== (pending.period || 'monthly')) {
      return { outcome: 'mismatch' };
    }
    if (pending.status === 'processed') return { outcome: 'already_processed' };

    if (cart.status === 'payment_failed') {
      tx.set(pendingRef, { status: 'payment_failed', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return { outcome: 'payment_failed' };
    }
    if (cart.status !== 'completed') return { outcome: 'pending' };

    const userRef = db.collection('users').doc(pending.userId);
    const txnRef = db.collection('maketouTransactions').doc(String(cart.paymentId || cartId));
    const [userSnap, txnSnap] = await Promise.all([tx.get(userRef), tx.get(txnRef)]);
    if (txnSnap.exists) {
      tx.set(pendingRef, { status: 'processed', processedAt: FieldValue.serverTimestamp() }, { merge: true });
      return { outcome: 'already_processed' };
    }

    const old = userSnap.exists ? (userSnap.data().subscription || {}) : {};
    let baseMs = Date.now();
    if (old.plan === pending.plan && old.status === 'active' && old.expiresAt?.toMillis) {
      baseMs = Math.max(baseMs, old.expiresAt.toMillis());
    }
    tx.set(userRef, {
      subscription: {
        plan: pending.plan, status: 'active', provider: 'maketou', cartId,
        paymentId: cart.paymentId || null,
        activatedAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(baseMs + (pending.period === 'annual' ? 365 : days) * 86400000),
        period: pending.period || 'monthly'
      }
    }, { merge: true });
    tx.set(txnRef, { cartId, userId: pending.userId, plan: pending.plan, createdAt: FieldValue.serverTimestamp() });
    tx.set(pendingRef, { status: 'processed', processedAt: FieldValue.serverTimestamp(), paymentId: cart.paymentId || null }, { merge: true });
    return { outcome: 'activated' };
  });
}
