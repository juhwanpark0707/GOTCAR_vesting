import type { Address, Hex } from "viem";
export type Allocation = {
  id: string;
  label: string;
  beneficiary: Address;
  contractAddress: Address;
  enabled: boolean;
  contractType: "unverified" | "reviewed-oz-v5" | "reviewed-oz-v5-cliff";
  verification?: { sourceUrl: string; runtimeCodeHash: Hex; reviewed: true };
  originalAllocation?: string;
};
// Public registry: all addresses and their associations are visible to visitors.
// Cliff deployment reproduced with solc 0.8.25 + the OpenZeppelin 5.5.0 source
// snapshot. All executable runtime bytes and immutable values matched on-chain.
// CBOR compiler metadata differs; see artifacts/verification for exact scope.
export const vestingContracts: Allocation[] = [
  {
    id: "allocation-001",
    label: "Initial allocation",
    beneficiary: "0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5",
    contractAddress: "0x499772E06e2E913626c5DAE866b61B36E6F4E171",
    contractType: "reviewed-oz-v5-cliff",
    verification: {
      reviewed: true,
      sourceUrl:
        "https://bscscan.com/address/0x499772E06e2E913626c5DAE866b61B36E6F4E171#code",
      runtimeCodeHash:
        "0x8e387e418f537664399ad1d9d28c8028b2dac462a229825d92420899f413c387",
    },
    enabled: true,
    originalAllocation: "3000000",
  },
];
