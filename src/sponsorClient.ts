import { isAddressEqual, type Hex } from 'viem';
import { claimTypedData, sponsorAddress, type ClaimIntent } from './config/sponsor';
import type { Allocation } from './config/vestingContracts';

export async function sponsorRequest<T>(body?: unknown, id?: string): Promise<T> {
  const response = await fetch(`/api/sponsor${id ? `?id=${encodeURIComponent(id)}` : ''}`, {
    method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Sponsor unavailable');
  return response.json() as Promise<T>;
}
export async function sponsorAvailable() {
  try {
    const result = await sponsorRequest<{ enabled: boolean; sponsorAddress: Hex }>();
    return result.enabled === true && isAddressEqual(result.sponsorAddress, sponsorAddress);
  } catch { return false; }
}
export function checkedIntent(intent: ClaimIntent, id: string, item: Allocation, beneficiary: Hex) {
  if (!/^0x[\da-f]{64}$/i.test(id) || intent.nonce !== id ||
    !isAddressEqual(intent.beneficiary, beneficiary) || !isAddressEqual(intent.contract, item.contractAddress) ||
    intent.audience !== window.location.origin || !Number.isSafeInteger(intent.deadline) ||
    intent.deadline < Date.now() / 1000 || intent.deadline > Date.now() / 1000 + 360) throw new Error('Sponsor verification failed');
  return claimTypedData(intent);
}
