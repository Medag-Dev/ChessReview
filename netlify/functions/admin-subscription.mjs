import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendEmail } from '../lib/sendpulse.mjs';
export default async req => {
  if(req.method!=='POST')return json(405,{error:'Méthode non autorisée.'});
  if(!originAllowed(req,process.env))return json(403,{error:'Origine non autorisée.'});
  try{
    const {auth,db}=adminServices();const token=bearerToken(req);if(!token)return json(401,{error:'Connexion requise.'});
    let decoded;try{decoded=await auth.verifyIdToken(token)}catch{return json(401,{error:'Session expirée.'})}
    const admins=String(process.env.ADMIN_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
    if(!decoded.email||!admins.includes(decoded.email.toLowerCase()))return json(403,{error:'Accès administrateur refusé.'});
    const body=await req.json().catch(()=>({}));const uid=String(body.uid||'');const plan=String(body.plan||'');const days=Math.max(1,Math.min(3650,Math.floor(Number(body.days)||30)));
    if(!/^[A-Za-z0-9_-]{10,150}$/.test(uid)||!['basic','premium','free'].includes(plan))return json(400,{error:'Utilisateur ou offre invalide.'});
    const ref=db.collection('users').doc(uid);const snap=await ref.get();if(!snap.exists)return json(404,{error:'Utilisateur introuvable.'});
    if(plan==='free')await ref.set({subscription:FieldValue.delete(),subscriptionAdminUpdatedAt:FieldValue.serverTimestamp()},{merge:true});
    else await ref.set({subscription:{plan,status:'active',provider:'admin',complimentary:true,grantedBy:decoded.email,activatedAt:FieldValue.serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+days*86400000),period:'manual'},subscriptionAdminUpdatedAt:FieldValue.serverTimestamp()},{merge:true});
    if(plan!=='free' && process.env.SENDPULSE_FROM_EMAIL && (process.env.SENDPULSE_API_KEY || (process.env.SENDPULSE_CLIENT_ID && process.env.SENDPULSE_CLIENT_SECRET))){
      try { const profile=snap.data(),email=(await auth.getUser(uid)).email || profile.email; if(email){const lang=profile.settings?.lang==='en'?'en':'fr';const name=profile.displayName||email.split('@')[0];const title=lang==='en'?'A complimentary ChessReview plan was granted':'Un abonnement ChessReview vous est offert';const intro=lang==='en'?`An administrator granted you ${plan} access for ${days} days.`:`Un administrateur vous a offert l’accès ${plan} pendant ${days} jours.`;await sendEmail({to:email,name,subject:title,templateData:{name,title,intro,cta:lang==='en'?'Open ChessReview':'Ouvrir ChessReview',url:`${process.env.SITE_URL||''}/#settings`,theme:profile.theme||'dark',boardStyle:profile.settings?.boardStyle||'green',lang},text:intro});}} catch(mailError){console.error('Admin grant email failed:',mailError.message)}
    }
    return json(200,{ok:true,uid,plan,days});
  }catch(e){if(e instanceof ConfigError)return json(503,{error:'Firebase Admin non configuré.'});console.error('admin-subscription',e);return json(500,{error:'Attribution impossible.'})}
};
