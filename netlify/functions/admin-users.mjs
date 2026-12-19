import { json, bearerToken } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { mailConfigured } from '../lib/sendpulse.mjs';
const iso = v => { try { const ms = v?.toMillis ? v.toMillis() : (typeof v === 'number' ? v : Date.parse(v)); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; } catch { return null; } };
function isAdmin(decoded, env) {
  const allowed = String(env.ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  return !!decoded?.email && allowed.includes(decoded.email.toLowerCase());
}
export default async req => {
  if (req.method !== 'GET') return json(405,{error:'Méthode non autorisée.'});
  try {
    const {auth,db}=adminServices(); const token=bearerToken(req);
    if(!token)return json(401,{error:'Connexion requise.'});
    let decoded; try{decoded=await auth.verifyIdToken(token)}catch{return json(401,{error:'Session expirée.'})}
    if(!isAdmin(decoded,process.env))return json(403,{error:'Accès administrateur refusé.'});
    const url=new URL(req.url);const cursor=url.searchParams.get('cursor');let q=db.collection('users').orderBy('createdAt','desc').limit(300);
    if(cursor){const cursorSnap=await db.collection('users').doc(cursor).get();if(!cursorSnap.exists)return json(400,{error:'Curseur administrateur invalide.'});q=q.startAfter(cursorSnap);}
    const snap=await q.get();
    const users=snap.docs.map(d=>{const x=d.data();return {uid:d.id,email:x.email||'',displayName:x.displayName||'',subscription:x.subscription?{plan:x.subscription.plan||'',status:x.subscription.status||'',provider:x.subscription.provider||'',expiresAt:iso(x.subscription.expiresAt)}:null,settings:{acquisitionSource:x.settings?.acquisitionSource||''}}});
    return json(200,{users,nextCursor:snap.size===300?snap.docs.at(-1).id:null,mailReady:mailConfigured(process.env)});
  }catch(e){if(e instanceof ConfigError)return json(503,{error:'Firebase Admin non configuré.'});console.error('admin-users',e);return json(500,{error:'Impossible de charger les utilisateurs.'})}
};
