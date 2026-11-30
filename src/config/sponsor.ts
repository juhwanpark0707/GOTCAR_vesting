import type { Address, Hex } from 'viem';

// Public addresses only. The signing key must never be a VITE_* variable.
export const sponsorAddress: Address = '0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe';
export const sponsoredToken: Address = '0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975';
export const sponsoredTokenHash = '0xb2d87e309fe5ed223def0daa1261f03fc46082aa277885e10ffb8b3b03cee8f8';
export const sponsorTypes = {
  SponsoredClaim: [
    { name: 'beneficiary', type: 'address' },
    { name: 'token', type: 'address' },
    { name: 'nonce', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
    { name: 'audience', type: 'string' },
  ],
} as const;
export type ClaimIntent = {
  beneficiary: Address; contract: Address; nonce: Hex; deadline: number; audience: string;
};
export function claimTypedData(intent: ClaimIntent) {
  return {
    domain: { name: 'GOTCAR Sponsored Claim', version: '1', chainId: 56, verifyingContract: intent.contract },
    types: sponsorTypes,
    primaryType: 'SponsoredClaim' as const,
    message: { beneficiary: intent.beneficiary, token: sponsoredToken, nonce: intent.nonce,
      deadline: BigInt(intent.deadline), audience: intent.audience },
  };
}
