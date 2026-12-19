import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed, siteBase } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { sendEmail } from '../lib/sendpulse.mjs';
export default async req => {
  if(req.method!=='POST')return json(405,{error:'Méthode non autorisée.'});
  if(!originAllowed(req,process.env))return json(403,{error:'Origine non autorisée.'});
  try{
    const {auth,db}=adminServices();const token=bearerToken(req);if(!token)return json(401,{error:'Connexion requise.'});
    let decoded;try{decoded=await auth.verifyIdToken(token)}catch{return json(401,{error:'Session expirée.'})}
    if(!decoded.email)return json(400,{error:'Adresse e-mail manquante.'});
    const body=await req.json().catch(()=>({}));if(body.event!=='welcome')return json(400,{error:'Événement non pris en charge.'});
    if(!process.env.SENDPULSE_FROM_EMAIL||!(process.env.SENDPULSE_API_KEY||(process.env.SENDPULSE_CLIENT_ID&&process.env.SENDPULSE_CLIENT_SECRET)))return json(503,{error:'SendPulse non configuré.'});
    const ref=db.collection('emailEvents').doc(`${decoded.uid}_welcome`);
    const claimed=await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists&&['sent','sending'].includes(snap.data().status))return false;tx.set(ref,{uid:decoded.uid,event:'welcome',status:'sending',createdAt:FieldValue.serverTimestamp(),retryAt:FieldValue.serverTimestamp()},{merge:true});return true;});
    if(!claimed)return json(200,{ok:true,duplicate:true});
    const userSnap=await db.collection('users').doc(decoded.uid).get();const profile=userSnap.exists?userSnap.data():{};const lang=profile.settings?.lang==='en'?'en':'fr';
    const title=lang==='en'?'Welcome to ChessReview':'Bienvenue sur ChessReview';const intro=lang==='en'?'Your chess workspace is ready. Connect your Chess.com or Lichess profile and start reviewing your games.':'Ton espace d’analyse est prêt. Connecte ton profil Chess.com ou Lichess et commence à revoir tes parties.';
    try{await sendEmail({to:decoded.email,name:profile.displayName||decoded.email.split('@')[0],subject:title,templateData:{name:profile.displayName||decoded.email.split('@')[0],title,intro,cta:lang==='en'?'Open my workspace':'Ouvrir mon espace',url:`${siteBase(process.env, req)}/`,theme:profile.theme||'dark',boardStyle:profile.settings?.boardStyle||'green',lang},text:intro});await ref.set({status:'sent',sentAt:FieldValue.serverTimestamp()},{merge:true});return json(200,{ok:true});}
    catch(e){await ref.set({status:'failed',error:String(e.message).slice(0,300),failedAt:FieldValue.serverTimestamp()},{merge:true});console.error('welcome email',e.message);return json(502,{error:'E-mail de bienvenue non envoyé.'});}
  }catch(e){if(e instanceof ConfigError)return json(503,{error:'Firebase Admin non configuré.'});console.error('sendpulse-event',e);return json(500,{error:'Impossible d’envoyer cet e-mail.'})}
};
