import { createPublicClient, decodeFunctionData, encodeDeployData, isAddress, isAddressEqual, keccak256, parseEventLogs, type Address, type Hex } from 'viem';
import { http } from 'viem';import { bsc } from 'viem/chains';
import { adminAddress, adminStore, type AdminEnv } from './adminAuth.js';
import { factoryAbi, factoryArtifact, factoryHash, walletHash } from '../src/admin/contract.js';
import { sponsoredToken } from '../src/config/sponsor.js';
import { vestingContracts, type Allocation } from '../src/config/vestingContracts.js';
import { ozV5Abi } from '../src/contracts/abi/ozV5.js';
const prefix='gotcar:registry:';
const clientFor=(env:AdminEnv)=>createPublicClient({chain:bsc,transport:http(env.SPONSOR_BSC_RPC_URL||'https://bsc-dataseed.bnbchain.org',{timeout:10000,retryCount:0})});
const factoryKey=(admin:Address)=>'gotcar:admin:factory:'+admin.toLowerCase();
export type FactoryRecord={address:Address;transaction:Hex};
export async function getFactory(env:AdminEnv){const admin=adminAddress(env);return admin?adminStore(env).get<FactoryRecord>(factoryKey(admin)):null;}
export async function verifyFactory(env:AdminEnv,address:Address){const admin=adminAddress(env);if(!admin)throw Error('Administrator denied');const client=clientFor(env);if(await client.getChainId()!==56)throw Error('Wrong chain');const code=await client.getCode({address});if(!code||keccak256(code)!==factoryHash(admin,sponsoredToken))throw Error('Factory verification failed');return client;}
export async function registerFactory(env:AdminEnv,hash:Hex){
 if(!/^0x[a-f0-9]{64}$/i.test(hash))throw Error('Invalid transaction');const admin=adminAddress(env)!;const client=clientFor(env);
 const receipt=await client.getTransactionReceipt({hash});if(receipt.status!=='success'||!receipt.contractAddress)throw Error('Factory deployment not confirmed');
 const block=await client.getBlockNumber();if(block<receipt.blockNumber+1n)throw Error('Waiting for confirmations');
 const transaction=await client.getTransaction({hash});const expected=encodeDeployData({abi:factoryAbi,bytecode:factoryArtifact.bytecode as Hex,args:[admin,sponsoredToken]});
 if(!isAddressEqual(transaction.from,admin)||transaction.input.toLowerCase()!==expected.toLowerCase()||transaction.value!==0n)throw Error('Factory verification failed');
 await verifyFactory(env,receipt.contractAddress);const record={address:receipt.contractAddress,transaction:hash};const store=adminStore(env);
 await store.command('SET',factoryKey(admin),JSON.stringify(record),'NX');
 const saved=await store.get<FactoryRecord>(factoryKey(admin));if(!saved||!isAddressEqual(saved.address,record.address))throw Error('Factory already configured');return saved;
}
type StoredAllocation={allocation:Allocation;start:string;duration:string;cliff:string;token:Address;chainId:56};
function checked(record:StoredAllocation|null){if(!record||record.chainId!==56||!isAddressEqual(record.token,sponsoredToken))return undefined;
 const expected=walletHash(BigInt(record.start),BigInt(record.duration),BigInt(record.cliff));
 if(record.allocation.verification?.runtimeCodeHash!==expected)return undefined;return record.allocation;
}
export async function registeredAllocations(env:AdminEnv,beneficiary:string){
 if(!isAddress(beneficiary,{strict:false}))throw Error('Invalid wallet');let store;try{store=adminStore(env)}catch{return []}
 const addresses=await store.command<string[]>('SMEMBERS',prefix+'wallet:'+beneficiary.toLowerCase());if(addresses.length>1000)throw Error('Too many allocations');
 const values=addresses.length?await store.command<(string|null)[]>('MGET',...addresses.map(a=>prefix+'allocation:'+a)):[];
 const rows=values.map(value=>checked(value?JSON.parse(value) as StoredAllocation:null));
 return rows.filter((a):a is Allocation=>!!a&&isAddressEqual(a.beneficiary,beneficiary as Address));
}
export async function resolveAllocation(env:AdminEnv,id:string,beneficiary:Address){
 const existing=vestingContracts.find(a=>a.id===id&&isAddressEqual(a.beneficiary,beneficiary));if(existing)return existing;
 if(!/^factory-0x[a-f0-9]{40}$/i.test(id))return undefined;
 const record=checked(await adminStore(env).get<StoredAllocation>(prefix+'allocation:'+id.slice(8).toLowerCase()));
 return record&&isAddressEqual(record.beneficiary,beneficiary)?record:undefined;
}
export async function registerBatch(env:AdminEnv,hash:Hex,metadata:{name?:string;note?:string}[]=[]){
 if(!/^0x[a-f0-9]{64}$/i.test(hash)||metadata.length>10)throw Error('Invalid transaction');
 const factory=await getFactory(env);if(!factory)throw Error('Factory not configured');const client=await verifyFactory(env,factory.address);
 const receipt=await client.getTransactionReceipt({hash});if(receipt.status!=='success'||!receipt.to||!isAddressEqual(receipt.to,factory.address))throw Error('Batch not confirmed');
 if(await client.getBlockNumber()<receipt.blockNumber+1n)throw Error('Waiting for confirmations');
 const tx=await client.getTransaction({hash});if(!isAddressEqual(tx.from,adminAddress(env)!))throw Error('Unexpected sender');
 const decoded=decodeFunctionData({abi:factoryAbi,data:tx.input});if(decoded.functionName!=='createBatch')throw Error('Unexpected transaction');
 const logs=parseEventLogs({abi:factoryAbi,logs:receipt.logs.filter(l=>isAddressEqual(l.address,factory.address)),strict:true});
 const summary=logs.find(l=>l.eventName==='BatchCreated') as unknown as {args:{batchId:Hex;count:bigint;total:bigint;digest:Hex}}|undefined;
 const allocations=logs.filter(l=>l.eventName==='AllocationCreated') as unknown as {args:{batchId:Hex;index:bigint;wallet:Address;beneficiary:Address;amount:bigint;start:bigint;duration:bigint;cliff:bigint;mode:number}}[];
 if(!summary||allocations.length!==Number(summary.args.count)||!allocations.length||allocations.length>10)throw Error('Incomplete batch');
 const store=adminStore(env);const records=[];
 for(const log of allocations){const a=log.args;if(a.batchId!==summary.args.batchId)throw Error('Batch mismatch');
  const expected=walletHash(a.start,a.duration,a.cliff);const code=await client.getCode({address:a.wallet});
  const owner=await client.readContract({address:a.wallet,abi:ozV5Abi,functionName:'owner'});
  if(!code||keccak256(code)!==expected||!isAddressEqual(owner,a.beneficiary))throw Error('Wallet verification failed');
  const allocation:Allocation={id:'factory-'+a.wallet.toLowerCase(),label:'GOTCAR allocation',beneficiary:a.beneficiary,contractAddress:a.wallet,enabled:true,contractType:'reviewed-oz-v5-cliff',originalAllocation:a.amount.toString(),verification:{sourceUrl:`https://bscscan.com/address/${a.wallet}#code`,runtimeCodeHash:expected,reviewed:true}};
  records.push({allocation,start:a.start.toString(),duration:a.duration.toString(),cliff:a.cliff.toString(),token:sponsoredToken,chainId:56} satisfies StoredAllocation);
 }
 // Idempotent, permanent records. A failed indexing request never resends funds.
 for(const record of records){const address=record.allocation.contractAddress.toLowerCase();await store.command('SET',prefix+'allocation:'+address,JSON.stringify(record));await store.command('SADD',prefix+'wallet:'+record.allocation.beneficiary.toLowerCase(),address);}
 const batch={id:summary.args.batchId,transaction:hash,factory:factory.address,createdAt:Date.now(),allocations:records.map((r,i)=>({...r.allocation,amount:allocations[i].args.amount.toString(),start:r.start,duration:r.duration,cliff:r.cliff,mode:allocations[i].args.mode,name:(metadata[i]?.name||'').slice(0,80),note:(metadata[i]?.note||'').slice(0,200)}))};
 const key='gotcar:admin:batch:'+batch.id;await store.command('SET',key,JSON.stringify(batch),'NX');await store.command('ZADD','gotcar:admin:batches:'+adminAddress(env)!.toLowerCase(),batch.createdAt,batch.id);return batch;
}
export async function batchHistory(env:AdminEnv){const store=adminStore(env);const ids=await store.command<string[]>('ZREVRANGE','gotcar:admin:batches:'+adminAddress(env)!.toLowerCase(),0,199);return(await Promise.all(ids.map(id=>store.get<{createdAt:number}>('gotcar:admin:batch:'+id)))).filter(Boolean).sort((a,b)=>b!.createdAt-a!.createdAt);}
