import { json, bearerToken, isAdminEmail, isAdminUser } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { mailConfigured, activeProvider } from '../lib/provider.mjs';

const iso = v => { try { const ms = v?.toMillis ? v.toMillis() : (typeof v === 'number' ? v : Date.parse(v)); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; } catch { return null; } };

// GET /.netlify/functions/admin-users[?cursor=...]  (réservé à ADMIN_EMAILS)
// Liste TOUS les comptes Firebase Authentication (administrateur compris), même ceux sans document Firestore.
export default async req => {
  if (req.method !== 'GET') return json(405, { error: 'Méthode non autorisée.' });
  try {
    const { auth, db } = adminServices();
    const token = bearerToken(req);
    if (!token) return json(401, { error: 'Connexion requise.' });
    let decoded;
    try { decoded = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    if (!isAdminUser(decoded, process.env)) return json(403, { error: 'Accès administrateur refusé.' });

    const cursor = new URL(req.url).searchParams.get('cursor') || undefined;
    const page = await auth.listUsers(300, cursor);
    const refs = page.users.map(u => db.collection('users').doc(u.uid));
    const docs = refs.length ? await db.getAll(...refs) : [];
    const byUid = new Map(docs.map(d => [d.id, d.exists ? d.data() : {}]));
    const users = page.users.map(u => {
      const x = byUid.get(u.uid) || {};
      const sub = x.subscription;
      return {
        uid: u.uid,
        email: u.email || x.email || '',
        displayName: x.displayName || u.displayName || '',
        isAdmin: isAdminEmail(u.email, process.env),
        subscription: sub ? { plan: sub.plan || '', status: sub.status || '', provider: sub.provider || '', expiresAt: iso(sub.expiresAt) } : null,
        settings: { acquisitionSource: x.settings?.acquisitionSource || '' }
      };
    });
    return json(200, { users, nextCursor: page.pageToken || null, mailReady: mailConfigured(process.env), mailProvider: activeProvider(process.env) });
  } catch (e) {
    if (e instanceof ConfigError) return json(503, { error: e.message });
    console.error('admin-users', e);
    return json(500, { error: 'Impossible de charger les utilisateurs : ' + String(e.message).slice(0, 160) });
  }
};
