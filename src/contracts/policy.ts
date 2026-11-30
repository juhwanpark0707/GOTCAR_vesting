import { isAddressEqual, type Address } from "viem";
import type { Allocation } from "../config/vestingContracts";
export function findAllocations(registry: Allocation[], wallet?: Address) {
  return wallet
    ? registry.filter(
        (item) => item.enabled && isAddressEqual(item.beneficiary, wallet),
      )
    : [];
}
export function requireReviewed(item: Allocation) {
  if (
    !item.enabled ||
    !["reviewed-oz-v5", "reviewed-oz-v5-cliff"].includes(item.contractType) ||
    !item.verification?.reviewed ||
    !/^0x[\da-f]{64}$/i.test(item.verification.runtimeCodeHash) ||
    !item.verification.sourceUrl.startsWith("https://")
  )
    throw new Error(
      "Contract verification pending. Claims are disabled until the deployed source and ABI have been reviewed.",
    );
}
export function balances(balance: bigint, released: bigint, claimable: bigint) {
  if (balance < 0n || released < 0n || claimable < 0n || claimable > balance)
    throw new Error("Inconsistent on-chain token amounts. Claim blocked.");
  const total = balance + released;
  return {
    total,
    released,
    claimable,
    locked: balance - claimable,
    progress:
      total === 0n
        ? 0
        : Number(((released + claimable) * 10_000n) / total) / 100,
  };
}
export function requireBeneficiary(
  expected: Address,
  actual: Address,
  wallet: Address,
) {
  if (!isAddressEqual(expected, actual) || !isAddressEqual(actual, wallet))
    throw new Error(
      "The on-chain beneficiary does not match this wallet. Claim blocked.",
    );
}
export function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/reject|denied|4001/i.test(message))
    return "Signature declined. No transaction was submitted.";
  if (/insufficient funds/i.test(message))
    return "Not enough BNB for gas. Add BNB and try again.";
  return message.length > 280 ? `${message.slice(0, 280)}…` : message;
}
