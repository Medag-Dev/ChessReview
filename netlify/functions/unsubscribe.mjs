import { timingSafeEqual, createHmac } from 'node:crypto';
import { adminServices } from '../lib/firebase.mjs';
import { json } from '../lib/http.mjs';
export default async req => {
  if(req.method!=='GET')return json(405,{error:'Méthode non autorisée.'});
  const url=new URL(req.url),uid=url.searchParams.get('uid')||'',token=url.searchParams.get('token')||'',secret=process.env.MARKETING_UNSUBSCRIBE_SECRET||process.env.MAKETOU_WEBHOOK_TOKEN||'';
  if(!secret||!uid||!token)return new Response('Lien de désinscription invalide.',{status:400,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  const expected=createHmac('sha256',secret).update(uid).digest('hex');const a=Buffer.from(token),b=Buffer.from(expected);
  if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Lien de désinscription invalide.',{status:403,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  try{const {db}=adminServices();await db.collection('users').doc(uid).set({settings:{marketingConsent:false},marketingUnsubscribedAt:new Date()},{merge:true});return new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Désinscription</title><body style="font:16px Arial;background:#f2f5ef;padding:48px;color:#1d2a1e"><main style="max-width:560px;margin:auto;background:white;padding:32px;border-radius:16px"><h1>Tu es désinscrit.</h1><p>Tu ne recevras plus les annonces et e-mails promotionnels de ChessReview. Les e-mails essentiels liés à ton compte et à tes paiements peuvent toujours être envoyés.</p><a href="/">Retour à ChessReview</a></main></body></html>',{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})}catch(e){console.error('unsubscribe',e);return new Response('Désinscription temporairement indisponible.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
};
