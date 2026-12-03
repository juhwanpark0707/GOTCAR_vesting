import { registeredAllocations } from '../server/registry.js';
export default async function handler(req:{method?:string;query:{beneficiary?:string|string[]}},res:{setHeader(n:string,v:string):void;status(n:number):{json(v:unknown):void}}){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET'||typeof req.query.beneficiary!=='string'){res.status(400).json({allocations:[]});return;}
 try{res.status(200).json({allocations:await registeredAllocations(process.env,req.query.beneficiary)});}catch{res.status(503).json({allocations:[]});}
}
