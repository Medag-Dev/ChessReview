import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export class ConfigError extends Error {}

// Retourne { auth, db }. Lève ConfigError (message explicite) si la variable manque ou est invalide.
export function adminServices(env = process.env) {
  if (!getApps().length) {
    const raw = env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new ConfigError('FIREBASE_SERVICE_ACCOUNT_JSON est absente des variables Netlify.');
    let account;
    try { account = JSON.parse(raw); } catch { throw new ConfigError('FIREBASE_SERVICE_ACCOUNT_JSON n’est pas un JSON valide.'); }
    if (account.private_key) account.private_key = account.private_key.replace(/\\n/g, '\n');
    initializeApp({ credential: cert(account) });
  }
  return { auth: getAuth(), db: getFirestore() };
}
