import { beforeEach, describe, expect, it, vi } from "vitest";
import { keccak256, type Address } from "viem";
const mocks = vi.hoisted(() => ({
  getChainId: vi.fn(),
  getBlock: vi.fn(),
  getCode: vi.fn(),
  readContract: vi.fn(),
}));
vi.mock("../src/config/network", () => ({ publicClient: mocks }));
vi.mock("../src/config/token", () => ({
  tokenAddress: "0x2222222222222222222222222222222222222222",
  tokenRuntimeCodeHash:
    "0x56570de287d73cd1cb6092bb8fdee6173974955fdef345ae579ee9f475ea7432",
}));
import { readAtTime, readVesting } from "../src/contracts/adapters/ozV5";
import {
  vestingContracts,
  type Allocation,
} from "../src/config/vestingContracts";
const wallet = vestingContracts[0].beneficiary;
const reviewed: Allocation = {
  ...vestingContracts[0],
  contractType: "reviewed-oz-v5",
  verification: {
    reviewed: true,
    runtimeCodeHash: keccak256("0x1234"),
    sourceUrl: "https://example.org/test-source",
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getChainId.mockResolvedValue(56);
  mocks.getBlock.mockResolvedValue({ number: 123n, timestamp: 150n });
  mocks.getCode.mockResolvedValue("0x1234");
  mocks.readContract.mockImplementation(
    async ({ functionName }: { functionName: string }) =>
      ({
        owner: wallet,
        start: 100n,
        duration: 100n,
        end: 200n,
        released: 20n,
        releasable: 30n,
        balanceOf: 80n,
        decimals: 18,
        symbol: "GOTCAR",
        vestedAmount: 75n,
      })[functionName as "owner"],
  );
});
describe("reviewed adapter with MOCK RPC; not live deployment verification", () => {
  it("reads and validates the supported cliff timestamp", async () => {
    const original = mocks.readContract.getMockImplementation()!;
    mocks.readContract.mockImplementation(async (params) =>
      params.functionName === "cliff" ? 150n : original(params),
    );
    expect(
      (
        await readVesting(
          { ...reviewed, contractType: "reviewed-oz-v5-cliff" },
          wallet,
        )
      ).cliff,
    ).toBe(150n);
  });
  it("blocks a cliff past the schedule end", async () => {
    const original = mocks.readContract.getMockImplementation()!;
    mocks.readContract.mockImplementation(async (params) =>
      params.functionName === "cliff" ? 201n : original(params),
    );
    await expect(
      readVesting(
        { ...reviewed, contractType: "reviewed-oz-v5-cliff" },
        wallet,
      ),
    ).rejects.toThrow("Unexpected");
  });
  it("blocks official token code mismatch", async () => {
    mocks.getCode.mockImplementation(async ({ address }) =>
      address === reviewed.contractAddress ? "0x1234" : "0xdead",
    );
    await expect(readVesting(reviewed, wallet)).rejects.toThrow(
      "token bytecode mismatch",
    );
  });
  it("reads a consistent block and computes remaining locked tokens", async () => {
    const result = await readVesting(reviewed, wallet);
    expect(result).toMatchObject({
      total: 100n,
      released: 20n,
      claimable: 30n,
      locked: 50n,
      blockNumber: 123n,
    });
    expect(
      mocks.readContract.mock.calls.every(
        ([params]) => params.blockNumber === 123n,
      ),
    ).toBe(true);
  });
  it("blocks unverified ABI before any RPC call", async () => {
    await expect(
      readVesting(
        { ...vestingContracts[0], contractType: "unverified" },
        wallet,
      ),
    ).rejects.toThrow("verification pending");
    expect(mocks.readContract).not.toHaveBeenCalled();
  });
  it("blocks bytecode mismatch or absent deployment", async () => {
    mocks.getCode.mockResolvedValue("0x");
    await expect(readVesting(reviewed, wallet)).rejects.toThrow("bytecode");
    expect(mocks.readContract).not.toHaveBeenCalled();
  });
  it("blocks wrong RPC chain", async () => {
    mocks.getChainId.mockResolvedValue(1);
    await expect(readVesting(reviewed, wallet)).rejects.toThrow(
      "BNB Smart Chain",
    );
  });
  it("propagates RPC failure and ABI mismatch without producing balances", async () => {
    mocks.readContract.mockRejectedValue(new Error("RPC decode failed"));
    await expect(readVesting(reviewed, wallet)).rejects.toThrow(
      "RPC decode failed",
    );
  });
  it("blocks on-chain beneficiary mismatch", async () => {
    await expect(
      readVesting(
        reviewed,
        "0x1111111111111111111111111111111111111111" as Address,
      ),
    ).rejects.toThrow("beneficiary");
  });
  it("uses the actual contract function at the selected future instant", async () => {
    const result = await readAtTime(reviewed, wallet, 175n);
    expect(result).toMatchObject({
      vested: 75n,
      available: 55n,
      timestamp: 175n,
    });
    expect(mocks.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "vestedAmount",
        args: ["0x2222222222222222222222222222222222222222", 175n],
        blockNumber: 123n,
      }),
    );
  });
  it("rejects a past query rather than subtracting current claims from historical balances", async () =>
    await expect(readAtTime(reviewed, wallet, 149n)).rejects.toThrow(
      "future-time-required",
    ));
});
