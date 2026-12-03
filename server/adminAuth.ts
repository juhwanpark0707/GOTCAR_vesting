import { createHash, randomBytes } from 'node:crypto';
import { getAddress, isAddress, verifyMessage, type Address, type Hex } from 'viem';
import { SponsorStore } from './store.js';
export type AdminEnv = NodeJS.ProcessEnv;
export const adminAddress=(env:AdminEnv):Address|undefined=>{
 const value=env.ADMIN_WALLET_ADDRESS?.trim();return value&&isAddress(value,{strict:false})&&!/^0x0{40}$/i.test(value)?getAddress(value):undefined;
};
export const adminOrigin=(env:AdminEnv)=>env.ADMIN_APP_ORIGIN?.trim()||env.SPONSOR_APP_ORIGIN?.trim()||'https://gotcar-claim-portal.vercel.app';
export function adminStore(env:AdminEnv){
 const url=env.ADMIN_REDIS_REST_URL?.trim()||env.SPONSOR_REDIS_REST_URL?.trim();
 const token=env.ADMIN_REDIS_REST_TOKEN?.trim()||env.SPONSOR_REDIS_REST_TOKEN?.trim();
 if(!url||!token||new URL(url).protocol!=='https:')throw Error('Administrator storage unavailable');
 return new SponsorStore(url,token);
}
export function adminReady(env:AdminEnv){try{const origin=adminOrigin(env);const url=new URL(origin);return !!adminAddress(env)&&url.protocol==='https:'&&url.origin===origin&&!!adminStore(env)}catch{return false}}
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
export const sessionCookie='__Host-gotcar_admin';
export const nonceCookie='__Host-gotcar_admin_nonce';
export function readCookie(header:string|undefined,name:string){return header?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);}
export function cookie(name:string,value:string,seconds:number){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`;}
export function loginMessage(env:AdminEnv,address:Address,nonce:string,issued:string,expires:string){
 const origin=adminOrigin(env);return `${new URL(origin).host} wants you to sign in with your Ethereum account:\n${address}\n\nSign in to GOTCAR administration. This does not authorize token transfers.\n\nURI: ${origin}\nVersion: 1\nChain ID: 56\nNonce: ${nonce}\nIssued At: ${issued}\nExpiration Time: ${expires}`;
}
export async function makeChallenge(env:AdminEnv,address:string,ip:string,store=adminStore(env)){
 const allowed=adminAddress(env);if(!allowed||!isAddress(address,{strict:false})||getAddress(address)!==allowed)throw Error('Administrator denied');
 await store.throttle('gotcar:admin:auth-rate:'+sha(ip)+':'+Math.floor(Date.now()/60000),10,120);
 const id=randomBytes(24).toString('hex');const issued=new Date().toISOString();const expires=new Date(Date.now()+300000).toISOString();
 const message=loginMessage(env,allowed,id,issued,expires);
 await store.put('gotcar:admin:nonce:'+id,{address:allowed,message,expires},300);
 return{id,message};
}
export async function verifyChallenge(env:AdminEnv,id:string,signature:Hex,browserNonce:string|undefined,store=adminStore(env)){
 if(!/^[a-f0-9]{48}$/.test(id)||browserNonce!==id||!/^0x[a-f0-9]{130}$/i.test(signature))throw Error('Administrator denied');
 const key='gotcar:admin:nonce:'+id;
 const record=await store.get<{address:Address;message:string;expires:string}>(key);
 if(!record||record.address!==adminAddress(env)||Date.parse(record.expires)<Date.now())throw Error('Administrator denied');
 // The server generated and stored the entire SIWE message: no client-supplied fields are trusted.
 if(!record.message.startsWith(new URL(adminOrigin(env)).host+' wants you to sign in')||!record.message.includes('URI: '+adminOrigin(env)+'\n'))throw Error('Administrator denied');
 if(!await verifyMessage({address:record.address,message:record.message,signature}))throw Error('Administrator denied');
 const consumed=await store.command('EVAL',"if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end redis.call('DEL',KEYS[1]);return 1",1,key,JSON.stringify(record));
 if(consumed!==1)throw Error('Administrator denied');
 const token=randomBytes(32).toString('hex');const expires=Date.now()+1800000;
 await store.put('gotcar:admin:session:'+sha(token),{address:record.address,expires},1800);
 return{token,address:record.address,expires};
}
export async function requireAdmin(env:AdminEnv,token:string|undefined,store=adminStore(env)){
 if(!adminAddress(env)||!token||!/^\w{64}$/.test(token))throw Error('Administrator denied');
 const session=await store.get<{address:Address;expires:number}>('gotcar:admin:session:'+sha(token));
 if(!session||session.address!==adminAddress(env)||session.expires<Date.now())throw Error('Administrator denied');
 return session;
}
export async function endSession(env:AdminEnv,token:string|undefined){if(token&&/^[a-f0-9]{64}$/.test(token))await adminStore(env).command('DEL','gotcar:admin:session:'+sha(token));}
