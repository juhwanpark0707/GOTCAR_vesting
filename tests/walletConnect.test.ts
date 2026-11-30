// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { EIP1193Provider } from "viem";
const mock = vi.hoisted(() => ({
  init: vi.fn(),
  connect: vi.fn(),
  request: vi.fn(),
  on: vi.fn(),
  disconnect: vi.fn(),
  abort: vi.fn(),
  session: {
    namespaces: {
      eip155: {
        accounts: ["eip155:56:0x1111111111111111111111111111111111111111"],
      },
    },
  },
}));
vi.mock("@walletconnect/universal-provider", () => ({
  default: { init: mock.init },
}));
import { gotcarWalletConnect } from "../src/walletConnect";
import { claimTypedData } from '../src/config/sponsor';
import { vestingContracts } from '../src/config/vestingContracts';
beforeEach(() => {
  vi.resetAllMocks();
  mock.session.namespaces.eip155.accounts = ['eip155:56:0x1111111111111111111111111111111111111111'];
  mock.init.mockResolvedValue({
    session: mock.session,
    on: mock.on,
    connect: mock.connect,
    request: mock.request,
    disconnect: mock.disconnect,
    abortPairingAttempt: mock.abort,
  });
});
it('permits only the scoped sponsored claim typed signature and rejects altered token/chain/domain', async () => {
  const item = vestingContracts[0];
  mock.session.namespaces.eip155.accounts = [`eip155:56:${item.beneficiary}`];
  const connector = gotcarWalletConnect('test', 'https://rpc.invalid')({ emitter: { emit: vi.fn() }, chains: [{ id: 56 }] } as never);
  const provider = await connector.getProvider() as EIP1193Provider;
  const typed = claimTypedData({ beneficiary: item.beneficiary, contract: item.contractAddress,
    nonce: `0x${'a'.repeat(64)}`, deadline: Math.floor(Date.now() / 1000) + 300, audience: window.location.origin });
  const encode = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? v.toString() : v);
  await provider.request({ method: 'eth_signTypedData_v4', params: [item.beneficiary, encode(typed)] });
  expect(mock.request).toHaveBeenCalledTimes(1);
  const altered = [
    { ...typed, domain: { ...typed.domain, chainId: 1 } },
    { ...typed, domain: { ...typed.domain, name: 'Permit' } },
    { ...typed, message: { ...typed.message, token: item.beneficiary } },
  ];
  for (const data of altered) await expect(provider.request({ method: 'eth_signTypedData_v4', params: [item.beneficiary, encode(data)] })).rejects.toThrow('verification');
  expect(mock.request).toHaveBeenCalledTimes(1);
});
it("connects authorized BSC session and exposes a restricted EIP-1193 bridge", async () => {
  const connector = gotcarWalletConnect(
    "public-test-id",
    "https://test-rpc.invalid",
  )({ emitter: { emit: vi.fn() }, chains: [{ id: 56 }] } as never);
  const connection = await connector.connect({});
  expect(connection.chainId).toBe(56);
  const provider = (await connector.getProvider()) as EIP1193Provider;
  expect(await provider.request({ method: "eth_chainId" })).toBe("0x38");
  await expect(
    provider.request({
      method: "personal_sign",
      params: ["0x", "0x1111111111111111111111111111111111111111"],
    }),
  ).rejects.toThrow("Unsupported");
  expect(mock.request).not.toHaveBeenCalled();
});
it("rejects transactions to arbitrary contracts before reaching the wallet", async () => {
  const connector = gotcarWalletConnect(
    "public-test-id",
    "https://test-rpc.invalid",
  )({ emitter: { emit: vi.fn() }, chains: [{ id: 56 }] } as never);
  const provider = (await connector.getProvider()) as EIP1193Provider;
  await expect(
    provider.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: "0x1111111111111111111111111111111111111111",
          to: "0x2222222222222222222222222222222222222222",
          data: "0x095ea7b3",
          value: "0x0",
        },
      ],
    }),
  ).rejects.toThrow("verification");
  expect(mock.request).not.toHaveBeenCalled();
});
