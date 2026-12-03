import { getAddress, keccak256, toHex, type Address, type Hex, type Abi } from 'viem';
import artifact from './distribution-artifact.json' with {type:'json'};
export const factoryArtifact = artifact.contracts.GotcarDistributionFactory;
export const walletArtifact = artifact.contracts.GotcarVestingWallet;
export const factoryAbi=factoryArtifact.abi as Abi;
export function runtimeCode(kind:'factory'|'wallet',values:Record<string,string|bigint>):Hex {
 const a=kind==='factory'?factoryArtifact:walletArtifact;let code=a.runtime.slice(2);
 for(const [key,refs] of Object.entries(a.immutables)){
  const value=values[key];if(value===undefined)throw Error('Missing immutable '+key);
  const encoded=(typeof value==='bigint'?toHex(value,{size:32}):'0x'+getAddress(value).slice(2).padStart(64,'0')).slice(2);
  for(const ref of refs){if(ref.length!==32)throw Error('Unexpected immutable size');code=code.slice(0,ref.start*2)+encoded+code.slice((ref.start+ref.length)*2);}
 }
 return ('0x'+code) as Hex;
}
export const factoryHash=(admin:Address,token:Address)=>keccak256(runtimeCode('factory',{admin,token}));
export const walletHash=(start:bigint,duration:bigint,cliff:bigint)=>keccak256(runtimeCode('wallet',{_start:start,_duration:duration,_cliff:start+cliff}));
