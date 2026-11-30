import { describe, expect, it } from "vitest";
import {
  balances,
  findAllocations,
  requireBeneficiary,
  requireReviewed,
} from "../src/contracts/policy";
import { localError, messages } from "../src/i18n";
import {
  vestingContracts,
  type Allocation,
} from "../src/config/vestingContracts";
const wallet = vestingContracts[0].beneficiary;
const other = "0x1111111111111111111111111111111111111111";
describe("allocation discovery and trust boundaries", () => {
  it("finds beneficiary case-insensitively", () =>
    expect(
      findAllocations(vestingContracts, wallet.toLowerCase() as typeof wallet),
    ).toHaveLength(1));
  it("returns no allocations for an unregistered or disconnected wallet", () => {
    expect(findAllocations(vestingContracts, other)).toEqual([]);
    expect(findAllocations(vestingContracts)).toEqual([]);
  });
  it("supports several contracts per beneficiary and excludes disabled entries", () => {
    const registry = [
      ...vestingContracts,
      { ...vestingContracts[0], id: "two" },
      { ...vestingContracts[0], id: "off", enabled: false },
    ];
    expect(findAllocations(registry, wallet)).toHaveLength(2);
  });
  it("blocks the supplied unverified deployment", () =>
    expect(() =>
      requireReviewed({ ...vestingContracts[0], contractType: "unverified" }),
    ).toThrow("verification pending"));
  it("blocks a claimed adapter without verified bytecode provenance", () => {
    const item: Allocation = {
      ...vestingContracts[0],
      contractType: "reviewed-oz-v5",
      verification: undefined,
    };
    expect(() => requireReviewed(item)).toThrow();
  });
  it("blocks any beneficiary mismatch", () => {
    expect(() => requireBeneficiary(wallet, other, wallet)).toThrow();
    expect(() => requireBeneficiary(wallet, wallet, other)).toThrow();
    expect(() => requireBeneficiary(wallet, wallet, wallet)).not.toThrow();
  });
});
describe("BigInt balances using mocked on-chain inputs", () => {
  const unit = 10n ** 18n;
  it("locked before unlock", () =>
    expect(balances(3000000n * unit, 0n, 0n)).toMatchObject({
      locked: 3000000n * unit,
      progress: 0,
    }));
  it("available after unlock", () =>
    expect(balances(3000000n * unit, 0n, 3000000n * unit)).toMatchObject({
      locked: 0n,
      progress: 100,
    }));
  it("partial claim preserves total", () =>
    expect(
      balances(2000000n * unit, 1000000n * unit, 2000000n * unit),
    ).toMatchObject({ total: 3000000n * unit, progress: 100 }));
  it("fully claimed", () =>
    expect(balances(0n, 3000000n * unit, 0n)).toMatchObject({
      total: 3000000n * unit,
      progress: 100,
    }));
  it("empty contract is zero progress without division by zero", () =>
    expect(balances(0n, 0n, 0n)).toMatchObject({ total: 0n, progress: 0 }));
  it("rejects impossible RPC data", () =>
    expect(() => balances(1n, 0n, 2n)).toThrow());
  it("preserves amounts beyond Number precision", () =>
    expect(balances(9007199254740993123456789n, 1n, 0n).total).toBe(
      9007199254740993123456790n,
    ));
});
describe("localized errors", () => {
  it.each(["ko", "en"] as const)(
    "handles refusal, insufficient gas, RPC and verification in %s",
    (lang) => {
      const t = messages[lang];
      expect(localError(new Error("User rejected request"), t)).toBe(
        t.rejected,
      );
      expect(localError(new Error("insufficient funds"), t)).toBe(
        t.insufficient,
      );
      expect(localError(new Error("fetch failed"), t)).toBe(t.networkError);
      expect(localError(new Error("bytecode mismatch"), t)).toBe(t.mismatch);
    },
  );
  it("has identical translation keys", () =>
    expect(Object.keys(messages.ko).sort()).toEqual(
      Object.keys(messages.en).sort(),
    ));
});
