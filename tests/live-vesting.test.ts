import { describe, it, expect } from "vitest";
import { readVesting, readAtTime } from "../src/contracts/adapters/ozV5";
import { vestingContracts } from "../src/config/vestingContracts";
import { publicClient } from "../src/config/network";
import { tokenAddress } from "../src/config/token";
import { ozV5Abi } from "../src/contracts/abi/ozV5";
// Explicit opt-in: read calls and eth_call simulation only. Never signs/sends.
describe.skipIf(process.env.RUN_LIVE !== "1")(
  "BSC read-only integration",
  () => {
    const item = vestingContracts[0];
    it("reads the pinned token and cliff deployment using the production adapter", async () => {
      const s = await readVesting(item, item.beneficiary);
      expect(s.total).toBe(3000000n * 10n ** 18n);
      expect(s.cliff).toBe(1795910400n);
      expect(s.start).toBe(1793318400n);
      expect(s.end).toBe(s.cliff);
      expect(s.released + s.claimable).toBe(s.total);
    }, 30000);
    it("confirms zero before cliff and all tokens vested exactly at cliff", async () => {
      const result = await Promise.all(
        [1795910399n, 1795910400n].map((timestamp) =>
          publicClient.readContract({
            address: item.contractAddress,
            abi: ozV5Abi,
            functionName: "vestedAmount",
            args: [tokenAddress!, timestamp],
          }),
        ),
      );
      expect(result).toEqual([0n, 3000000n * 10n ** 18n]);
      const future = await readAtTime(item, item.beneficiary, 3815510400n);
      expect(future.vested).toBe(3000000n * 10n ** 18n);
    }, 30000);
    it("simulates release without signing or sending any transaction", async () => {
      const { request } = await publicClient.simulateContract({
        address: item.contractAddress,
        abi: ozV5Abi,
        functionName: "release",
        args: [tokenAddress!],
        account: item.beneficiary,
      });
      expect(request.functionName).toBe("release");
      expect(request.args).toEqual([tokenAddress]);
    }, 30000);
  },
);
