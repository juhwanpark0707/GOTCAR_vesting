// @vitest-environment jsdom
import React from "react";
import { encodeAbiParameters, encodeEventTopics, erc20Abi } from "viem";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => {
  const account = "0x1111111111111111111111111111111111111111";
  const item = {
    id: "mock",
    label: "Mock allocation",
    beneficiary: account,
    contractAddress: "0x3333333333333333333333333333333333333333",
    enabled: true,
    contractType: "reviewed-oz-v5",
  };
  return {
    account,
    item,
    snapshot: vi.fn(),
    simulate: vi.fn(),
    estimate: vi.fn(),
    gasPrice: vi.fn(),
    receipt: vi.fn(),
    write: vi.fn(),
    chain: vi.fn(),
    addresses: vi.fn(),
    state: {
      status: "connected",
      current: "mock",
      connections: new Map([["mock", { chainId: 56, accounts: [account] }]]),
    },
  };
});
vi.mock("wagmi", () => ({
  useConnection: () => ({ address: mock.account }),
  useWalletClient: () => ({
    data: {
      getChainId: mock.chain,
      getAddresses: mock.addresses,
      writeContract: mock.write,
    },
  }),
}));
vi.mock("../src/config/network", () => ({
  config: { state: mock.state },
  publicClient: {
    simulateContract: mock.simulate,
    estimateContractGas: mock.estimate,
    getGasPrice: mock.gasPrice,
    waitForTransactionReceipt: mock.receipt,
  },
}));
vi.mock("../src/config/token", () => ({
  tokenAddress: "0x2222222222222222222222222222222222222222",
}));
vi.mock("../src/config/vestingContracts", () => ({
  vestingContracts: [mock.item],
}));
vi.mock("../src/contracts/adapters/ozV5", () => ({
  readVesting: mock.snapshot,
}));
import { useClaim } from "../src/hooks/useClaim";
import type { Allocation } from "../src/config/vestingContracts";
let client: QueryClient;
const afterSuccess = vi.fn();
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client }, children);
beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  mock.state.connections.set("mock", { chainId: 56, accounts: [mock.account] });
  mock.state.status = "connected";
  mock.chain.mockResolvedValue(56);
  mock.addresses.mockResolvedValue([mock.account]);
  mock.snapshot.mockResolvedValue({ claimable: 100n, decimals: 18 });
  mock.simulate.mockResolvedValue({
    request: { address: mock.item.contractAddress },
  });
  mock.estimate.mockResolvedValue(100n);
  mock.gasPrice.mockResolvedValue(1n);
  mock.write.mockResolvedValue(`0x${"a".repeat(64)}`);
  mock.receipt.mockImplementation(() => new Promise(() => {}));
});
afterEach(() => {
  cleanup();
  client.clear();
});
describe("claim lifecycle with mocked wallet, NO asset movement", () => {
  it("requires review after successful simulation and prevents duplicate submission", async () => {
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.review).toBeDefined();
    expect(mock.write).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.submit();
      await result.current.submit();
    });
    expect(mock.write).toHaveBeenCalledTimes(1);
    expect(result.current.stage).toBe("pending");
    expect(localStorage.getItem("gotcar-pending-claim-v1")).toContain("0xaaaa");
  });
  it.each(["User rejected request", "insufficient funds"])(
    "handles %s and allows retry before submission",
    async (message) => {
      const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
      await act(() => result.current.prepare(mock.item as Allocation));
      mock.write.mockRejectedValue(new Error(message));
      await act(() => result.current.submit());
      expect(result.current.stage).toBe("error");
      expect(result.current.busy).toBe(false);
      mock.write.mockResolvedValue(`0x${"b".repeat(64)}`);
      await act(() => result.current.prepare(mock.item as Allocation));
      expect(result.current.review).toBeDefined();
    },
  );
  it("blocks a failed simulation without requesting a signature", async () => {
    mock.simulate.mockRejectedValue(new Error("execution reverted"));
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.stage).toBe("error");
    expect(mock.write).not.toHaveBeenCalled();
  });
  it("rechecks wallet chain after review", async () => {
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    mock.chain.mockResolvedValue(1);
    await act(() => result.current.submit());
    expect(mock.write).not.toHaveBeenCalled();
    expect(result.current.stage).toBe("error");
  });
  it("does not unlock pending claims after receipt RPC errors or reload", async () => {
    mock.receipt.mockRejectedValue(new Error("RPC unavailable"));
    localStorage.setItem(
      "gotcar-pending-claim-v1",
      JSON.stringify({
        hash: `0x${"c".repeat(64)}`,
        account: mock.account,
        contract: mock.item.contractAddress,
        token: "0x2222222222222222222222222222222222222222",
      }),
    );
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await waitFor(() => expect(mock.receipt).toHaveBeenCalled());
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.stage).toBe("pending");
    expect(mock.simulate).not.toHaveBeenCalled();
  });
  it("handles a reverted transaction receipt and removes the pending lock", async () => {
    mock.receipt.mockResolvedValue({ status: "reverted", logs: [] });
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    await act(() => result.current.submit());
    await waitFor(() => expect(result.current.stage).toBe("error"));
    expect(localStorage.getItem("gotcar-pending-claim-v1")).toBeNull();
    expect(afterSuccess).not.toHaveBeenCalled();
  });
  it("reports the actual GOTCAR Transfer amount after two confirmations", async () => {
    mock.receipt.mockResolvedValue({
      status: "success",
      logs: [
        {
          address: "0x2222222222222222222222222222222222222222",
          topics: encodeEventTopics({
            abi: erc20Abi,
            eventName: "Transfer",
            args: {
              from: mock.item.contractAddress as `0x${string}`,
              to: mock.account as `0x${string}`,
            },
          }),
          data: encodeAbiParameters([{ type: "uint256" }], [99n]),
        },
      ],
    });
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    await act(() => result.current.submit());
    await waitFor(() => expect(result.current.stage).toBe("success"));
    expect(result.current.received).toBe(99n);
    expect(mock.receipt).toHaveBeenCalledWith(
      expect.objectContaining({ confirmations: 2 }),
    );
    expect(afterSuccess).toHaveBeenCalledTimes(1);
  });
});
