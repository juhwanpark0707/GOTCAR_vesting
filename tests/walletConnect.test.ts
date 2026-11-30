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
beforeEach(() => {
  vi.resetAllMocks();
  mock.init.mockResolvedValue({
    session: mock.session,
    on: mock.on,
    connect: mock.connect,
    request: mock.request,
    disconnect: mock.disconnect,
    abortPairingAttempt: mock.abort,
  });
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
