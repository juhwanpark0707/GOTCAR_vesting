import {privateKeyToAccount} from "viem/accounts";
import {afterAll,beforeAll,it,expect} from 'vitest';
import {createRequire} from 'node:module';
const ganache=createRequire(new URL('../contract-tests/package.json',import.meta.url))('ganache') as {provider(options:unknown):any};import solc from 'solc';import {readFileSync} from 'node:fs';
import {createPublicClient,createWalletClient,custom,getAddress,erc20Abi,keccak256,parseAbi,parseEventLogs,type Address,type Hex} from 'viem';
import {bsc} from 'viem/chains';import {factoryAbi,factoryArtifact,factoryHash,walletHash,walletArtifact} from '../src/admin/contract';
const provider=ganache.provider({chain:{chainId:56,hardfork:'shanghai'},wallet:{totalAccounts:3},logging:{quiet:true}});
const client=createPublicClient({chain:bsc,transport:custom(provider as any)});const wallet=createWalletClient({chain:bsc,transport:custom(provider as any)});
let admin:Address,receiver:Address,other:Address,token:Address,factory:Address;
const localAccount=(address:Address)=>privateKeyToAccount(provider.getInitialAccounts()[address.toLowerCase()].secretKey as Hex);
const abi=walletArtifact.abi as any;
async function send(address:Address,contractAbi:any,functionName:string,args:any[],account=admin){const hash=await wallet.writeContract({address,abi:contractAbi,functionName,args,account:localAccount(account)});const r=await client.waitForTransactionReceipt({hash});if(r.status!=='success')throw Error('reverted');return r;}
beforeAll(async()=>{
 [admin,receiver,other]=(await client.request({method:'eth_accounts'} as any) as Address[]).map(a=>getAddress(a));
 const input={language:'Solidity',sources:{'Token.sol':{content:'pragma solidity 0.8.25; import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol"; contract Token is ERC20 { constructor() ERC20("GOTCAR","GOTCAR") { _mint(msg.sender,1000000 ether); } }'}},settings:{evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
 const compiled=JSON.parse(solc.compile(JSON.stringify(input),{import:(name:string)=>({contents:readFileSync('node_modules/'+name,'utf8')})})).contracts['Token.sol'].Token;
 const hash=await wallet.deployContract({abi:compiled.abi,bytecode:('0x'+compiled.evm.bytecode.object) as Hex,account:localAccount(admin)});token=(await client.waitForTransactionReceipt({hash})).contractAddress!;
 const factoryTx=await wallet.deployContract({abi:factoryAbi,bytecode:factoryArtifact.bytecode as Hex,args:[admin,token],account:localAccount(admin)});factory=(await client.waitForTransactionReceipt({hash:factoryTx})).contractAddress!;
 await send(token,erc20Abi,'approve',[factory,1000000n*10n**18n]);
},30000);
afterAll(async()=>{await provider.disconnect()});
it('reproduces the factory runtime including the administrator and token immutables',async()=>{expect(keccak256((await client.getCode({address:factory}))!)).toBe(factoryHash(admin,token))});
it('atomically creates and funds isolated lockup, linear and cliff schedules',async()=>{
 const now=(await client.getBlock()).timestamp;const start=now+1000n;const amount=100n*10n**18n;const entries=[{beneficiary:receiver,amount,start,duration:0n,cliff:0n,mode:0},{beneficiary:receiver,amount,start,duration:100n,cliff:0n,mode:1},{beneficiary:receiver,amount,start,duration:100n,cliff:40n,mode:3}];const id=('0x'+'33'.repeat(32)) as Hex;
 const receipt=await send(factory,factoryAbi,'createBatch',[id,entries]);const logs=parseEventLogs({abi:factoryAbi,logs:receipt.logs,eventName:'AllocationCreated'}) as any[];expect(logs).toHaveLength(3);
 for(let i=0;i<logs.length;i++){const a=logs[i].args;expect(await client.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[a.wallet]})).toBe(amount);expect(keccak256((await client.getCode({address:a.wallet}))!)).toBe(walletHash(start,entries[i].duration,entries[i].cliff));expect(await client.readContract({address:a.wallet,abi,functionName:'owner'})).toBe(receiver);}
 const lock=logs[0].args.wallet;const cliff=logs[2].args.wallet;
 expect(await client.readContract({address:lock,abi,functionName:'vestedAmount',args:[token,start-1n]})).toBe(0n);expect(await client.readContract({address:lock,abi,functionName:'vestedAmount',args:[token,start]})).toBe(amount);
 expect(await client.readContract({address:cliff,abi,functionName:'vestedAmount',args:[token,start+39n]})).toBe(0n);expect(await client.readContract({address:cliff,abi,functionName:'vestedAmount',args:[token,start+40n]})).toBe(amount*40n/100n);
 await expect(client.simulateContract({address:factory,abi:factoryAbi,functionName:'createBatch',args:[id,entries],account:admin})).rejects.toThrow();
 // Release is permissionless, but the beneficiary receives all tokens; the caller receives none.
 await provider.request({method:'evm_setTime',params:[Number(start+200n)*1000]});await provider.request({method:'evm_mine',params:[]});
 await send(lock,abi,'release',[token],other);expect(await client.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[receiver]})).toBe(amount);expect(await client.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[other]})).toBe(0n);
},30000);
it('rejects non-administrators and invalid batches without moving tokens',async()=>{const amount=10n**18n;const entry={beneficiary:receiver,amount,start:2000000000n,duration:0n,cliff:0n,mode:0};const id=('0x'+'44'.repeat(32)) as Hex;const before=await client.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[admin]});await expect(client.simulateContract({address:factory,abi:factoryAbi,functionName:'createBatch',args:[id,[entry]],account:other})).rejects.toThrow();await expect(client.simulateContract({address:factory,abi:factoryAbi,functionName:'createBatch',args:[id,[entry,{...entry,amount:0n}]],account:admin})).rejects.toThrow();expect(await client.readContract({address:token,abi:erc20Abi,functionName:'balanceOf',args:[admin]})).toBe(before)});

