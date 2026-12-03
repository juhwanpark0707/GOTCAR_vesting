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
    verification: {reviewed:true,sourceUrl:"https://example.invalid/verified",runtimeCodeHash:"0x"+"1".repeat(64)},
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
    sign: vi.fn(),
    sponsorAvailable: vi.fn(),
    sponsorRequest: vi.fn(),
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
      signTypedData: mock.sign,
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
vi.mock('../src/sponsorClient', async original => ({
  ...await original<typeof import('../src/sponsorClient')>(),
  sponsorAvailable: mock.sponsorAvailable, sponsorRequest: mock.sponsorRequest,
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
  mock.sponsorAvailable.mockResolvedValue(true);
  mock.sign.mockResolvedValue('0xab');
  const id = `0x${'d'.repeat(64)}`;
  mock.sponsorRequest.mockImplementation((body) => body?.action === 'challenge' ? Promise.resolve({ id,
    intent: { beneficiary: mock.account, contract: mock.item.contractAddress, nonce: id,
      deadline: Math.floor(Date.now() / 1000) + 300, audience: window.location.origin } }) :
    Promise.resolve({ state: 'signed', hash: `0x${'a'.repeat(64)}` }));
});
afterEach(() => {
  cleanup();
  client.clear();
});
describe("claim lifecycle with mocked wallet, NO asset movement", () => {
  it('blocks claims during sponsorship outages without signing or offering a user-paid fallback', async () => {
    mock.sponsorAvailable.mockResolvedValue(false);
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.stage).toBe('error');
    expect(result.current.review).toBeUndefined();
    expect(mock.sign).not.toHaveBeenCalled();
    expect(mock.write).not.toHaveBeenCalled();
  });
  it('sponsors a zero-BNB user through a free scoped signature, never a user-paid transaction', async () => {
    mock.sponsorAvailable.mockResolvedValue(true);
    const id = `0x${'b'.repeat(64)}`;
    mock.sponsorRequest.mockImplementation((body) => body?.action === 'challenge' ? Promise.resolve({ id,
      intent: { beneficiary: mock.account, contract: mock.item.contractAddress, nonce: id,
        deadline: Math.floor(Date.now() / 1000) + 300, audience: window.location.origin } }) :
      body?.action === 'claim' ? Promise.resolve({ hash: `0x${'a'.repeat(64)}` }) : new Promise(() => {}));
    mock.sign.mockResolvedValue('0xab');
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.review?.sponsored).toBe(true);
    expect(mock.simulate.mock.calls[0][0].account).toBe('0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe');
    await act(() => result.current.submit());
    expect(mock.sign).toHaveBeenCalledTimes(1);
    expect(mock.sign.mock.calls[0][0].domain.name).toBe('GOTCAR Sponsored Claim');
    expect(mock.write).not.toHaveBeenCalled();
    expect(result.current.stage).toBe('pending');
    expect(localStorage.getItem('gotcar-pending-claim-v1')).toContain(id);
  });
  it('keeps a recoverable sponsored request after a lost server response without charging the user', async () => {
    mock.sponsorAvailable.mockResolvedValue(true);
    const id = `0x${'c'.repeat(64)}`;
    mock.sponsorRequest.mockImplementation((body) => body?.action === 'challenge' ? Promise.resolve({ id,
      intent: { beneficiary: mock.account, contract: mock.item.contractAddress, nonce: id,
        deadline: Math.floor(Date.now() / 1000) + 300, audience: window.location.origin } }) : Promise.reject(new Error('timeout')));
    mock.sign.mockResolvedValue('0xab');
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    await act(() => result.current.submit());
    expect(result.current.stage).toBe('pending');
    await act(() => result.current.submit());
    expect(mock.sign).toHaveBeenCalledTimes(1); expect(mock.write).not.toHaveBeenCalled();
    expect(localStorage.getItem('gotcar-pending-claim-v1')).toContain(id);
  });
  it("requires review after successful simulation and prevents duplicate submission", async () => {
    const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
    await act(() => result.current.prepare(mock.item as Allocation));
    expect(result.current.review).toBeDefined();
    expect(mock.write).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.submit();
      await result.current.submit();
    });
    expect(mock.sign).toHaveBeenCalledTimes(1);
    expect(mock.write).not.toHaveBeenCalled();
    expect(result.current.stage).toBe("pending");
    expect(localStorage.getItem("gotcar-pending-claim-v1")).toContain("0xaaaa");
  });
  it.each(["User rejected request", "insufficient funds"])(
    "handles %s and allows retry before submission",
    async (message) => {
      const { result } = renderHook(() => useClaim(afterSuccess), { wrapper });
      await act(() => result.current.prepare(mock.item as Allocation));
      mock.sign.mockRejectedValue(new Error(message));
      await act(() => result.current.submit());
      expect(result.current.stage).toBe("error");
      expect(result.current.busy).toBe(false);
      mock.sign.mockResolvedValue('0xab');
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
