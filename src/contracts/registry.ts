import { isAddress, isAddressEqual, type Address } from 'viem';
import { vestingContracts, type Allocation } from '../config/vestingContracts';
import { requireReviewed } from './policy';
const additional=new Map<string,Allocation>();
export const knownAllocations=()=>[...new Map([...additional.values(),...vestingContracts].map(item=>[item.contractAddress.toLowerCase(),item])).values()];
export async function loadAllocations(wallet:Address){
 const response=await fetch('/api/allocations?beneficiary='+encodeURIComponent(wallet),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Unable to load allocations');
 const data=await response.json();if(!Array.isArray(data.allocations)||data.allocations.length>1000)throw Error('Invalid allocations');
 for(const item of data.allocations as Allocation[]){requireReviewed(item);if(!isAddress(item.contractAddress)||!isAddress(item.beneficiary)||!isAddressEqual(item.beneficiary,wallet)||item.id!=='factory-'+item.contractAddress.toLowerCase())throw Error('Invalid allocation');additional.set(item.id,item);}
 return knownAllocations().filter(a=>isAddressEqual(a.beneficiary,wallet));
}
