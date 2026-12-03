import { adminAddress, adminOrigin, adminReady, cookie, endSession, makeChallenge, nonceCookie, readCookie, requireAdmin, sessionCookie, verifyChallenge } from '../server/adminAuth.js';
import { batchHistory, getFactory, registerBatch, registerFactory } from '../server/registry.js';
import type { Hex } from 'viem';
type Request={method?:string;headers:Record<string,string|string[]|undefined>;query:Record<string,string|string[]|undefined>;body?:unknown};
type Response={setHeader(name:string,value:string|string[]):void;status(code:number):Response;json(value:unknown):void};
export const config={maxDuration:60};
export default async function handler(req:Request,res:Response){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex, nofollow');
 const env=process.env;const ready=adminReady(env);const cookies=String(req.headers.cookie||'');
 if(!ready){res.status(req.method==='GET'?200:503).json({ready:false,authenticated:false,error:'ADMIN_NOT_CONFIGURED'});return;}
 const token=readCookie(cookies,sessionCookie);
 if(req.method==='GET'){
  try{const session=await requireAdmin(env,token);const action=req.query.action;
   if(action==='history'){res.status(200).json({batches:await batchHistory(env)});return;}
   res.status(200).json({ready:true,authenticated:true,address:session.address,expires:session.expires,factory:await getFactory(env)});
  }catch{res.status(req.query.action==='history'?401:200).json({ready:true,authenticated:false,error:'ADMIN_DENIED'});}return;
 }
 if(req.method!=='POST'||req.headers.origin!==adminOrigin(env)){res.status(403).json({error:'ADMIN_DENIED'});return;}
 try{
  const body=(typeof req.body==='string'?JSON.parse(req.body):req.body) as Record<string,unknown>;
  if(!body||JSON.stringify(body).length>50000)throw Error('Invalid request');
  if(body.action==='challenge'&&typeof body.address==='string'){
   const result=await makeChallenge(env,body.address,String(req.headers['x-forwarded-for']||'').split(',')[0]);res.setHeader('Set-Cookie',cookie(nonceCookie,result.id,300));res.status(200).json(result);return;
  }
  if(body.action==='login'&&typeof body.id==='string'&&typeof body.signature==='string'){
   const session=await verifyChallenge(env,body.id,body.signature as Hex,readCookie(cookies,nonceCookie));res.setHeader('Set-Cookie',[cookie(sessionCookie,session.token,1800),cookie(nonceCookie,'',0)]);res.status(200).json({authenticated:true,address:session.address,expires:session.expires});return;
  }
  if(body.action==='logout'){await endSession(env,token);res.setHeader('Set-Cookie',[cookie(sessionCookie,'',0),cookie(nonceCookie,'',0)]);res.status(200).json({authenticated:false});return;}
  await requireAdmin(env,token);
  if(body.action==='factory'&&typeof body.hash==='string'){res.status(200).json({factory:await registerFactory(env,body.hash as Hex)});return;}
  if(body.action==='register'&&typeof body.hash==='string'){
   const metadata=Array.isArray(body.metadata)?body.metadata:[];
   if(metadata.some(m=>!m||typeof m!=='object'||(m.name!==undefined&&typeof m.name!=='string')||(m.note!==undefined&&typeof m.note!=='string')))throw Error('Invalid metadata');
   res.status(200).json({batch:await registerBatch(env,body.hash as Hex,metadata)});return;
  }
  res.status(400).json({error:'INVALID_ADMIN_REQUEST'});
 }catch(error){const denied=/denied/i.test(String(error));res.status(denied?403:503).json({error:denied?'ADMIN_DENIED':'ADMIN_REQUEST_UNAVAILABLE'});}
}
