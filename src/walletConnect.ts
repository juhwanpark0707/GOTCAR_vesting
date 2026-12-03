import { knownAllocations } from "./contracts/registry";
import { createConnector } from "wagmi";
import {
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  hashTypedData,
  type Address,
  type EIP1193Provider,
} from "viem";
import type UniversalProvider from "@walletconnect/universal-provider";
import { tokenAddress } from "./config/token";
import { ozV5Abi } from "./contracts/abi/ozV5";
import { requireReviewed } from "./contracts/policy";
import { checkedIntent } from './sponsorClient';

// WalletConnect's official Universal Provider, without unrelated sign-in,
// embedded-wallet, payment or token-approval SDKs. QR is rendered locally.
let uri = "";
const listeners = new Set<() => void>();
const updateUri = (value: string) => {
  uri = value;
  listeners.forEach((listener) => listener());
};
export const subscribeUri = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getUri = () => uri;
let cancelPairing: (() => void) | undefined;
export function closePairing() {
  cancelPairing?.();
  updateUri("");
}

export function gotcarWalletConnect(projectId: string, rpcUrl: string) {
  let provider: UniversalProvider | undefined;
  let initialization: Promise<UniversalProvider> | undefined;
  let currentChain = 56;
  return createConnector((config) => {
    const accounts = (): readonly Address[] => [
      ...new Set(
        (provider?.session?.namespaces.eip155?.accounts || [])
          .filter((a) => a.startsWith(`eip155:${currentChain}:`))
          .map((a) => getAddress(a.split(":")[2])),
      ),
    ];
    async function init() {
      if (provider) return provider;
      initialization ||= import("@walletconnect/universal-provider")
        .then(async ({ default: Universal }) => {
          const client = await Universal.init({
            projectId,
            metadata: {
              name: "GOTCAR Claim Portal",
              description: "View and claim vested GOTCAR",
              url:
                typeof window !== "undefined"
                  ? window.location.origin
                  : "http://localhost",
              icons: [],
            },
          });
          client.on("display_uri", (value: string) => updateUri(value));
          client.on("accountsChanged", () =>
            config.emitter.emit("change", { accounts: accounts() }),
          );
          client.on("chainChanged", (value: string | number) => {
            currentChain = Number(value);
            config.emitter.emit("change", {
              chainId: currentChain,
              accounts: accounts(),
            });
          });
          client.on("disconnect", () => config.emitter.emit("disconnect"));
          cancelPairing = () => client.abortPairingAttempt();
          provider = client;
          return client;
        })
        .catch((error) => {
          initialization = undefined;
          throw error;
        });
      return initialization;
    }
    const bridge = {
      async request({ method, params }: { method: string; params?: unknown }) {
        const client = await init();
        if (method === "eth_chainId") return `0x${currentChain.toString(16)}`;
        if (method === "eth_accounts" || method === "eth_requestAccounts")
          return accounts();
        if (method === 'eth_signTypedData_v4') {
          const [signer, encoded] = params as [Address, string];
          const data = JSON.parse(encoded);
          const item = knownAllocations().find(v =>
            isAddressEqual(v.contractAddress, data.domain?.verifyingContract) &&
            isAddressEqual(v.beneficiary, signer));
          if (!item || currentChain !== 56 || !accounts().some(a => isAddressEqual(a, signer)))
            throw new Error('Sponsor verification failed');
          requireReviewed(item);
          const expected = checkedIntent({ beneficiary: data.message?.beneficiary,
            contract: item.contractAddress, nonce: data.message?.nonce,
            deadline: Number(data.message?.deadline), audience: data.message?.audience },
            data.message?.nonce, item, signer);
          if (hashTypedData(data) !== hashTypedData(expected)) throw new Error('Sponsor verification failed');
          return client.request({ method, params: params as unknown[] }, 'eip155:56');
        }
        if (method === "eth_sendTransaction") {
          const [tx] = params as [
            { to: Address; from: Address; data: string; value?: string },
          ];
          const item = knownAllocations().find((v) =>
            isAddressEqual(v.contractAddress, tx.to),
          );
          if (
            !item ||
            !tokenAddress ||
            currentChain !== 56 ||
            !accounts().some((a) => isAddressEqual(a, tx.from)) ||
            !isAddressEqual(item.beneficiary, tx.from) ||
            BigInt(tx.value || "0") !== 0n
          )
            throw new Error("Contract verification failed");
          requireReviewed(item);
          if (
            tx.data.toLowerCase() !==
            encodeFunctionData({
              abi: ozV5Abi,
              functionName: "release",
              args: [tokenAddress],
            }).toLowerCase()
          )
            throw new Error("Contract verification failed");
          return client.request(
            { method, params: params as unknown[] },
            "eip155:56",
          );
        }
        throw new Error(`Unsupported wallet method: ${method}`);
      },
      on(event: string, listener: (...args: unknown[]) => void) {
        void init().then((client) => client.on(event, listener));
      },
      removeListener(event: string, listener: (...args: unknown[]) => void) {
        provider?.removeListener(event, listener);
      },
    } as EIP1193Provider;
    return {
      id: "gotcarWalletConnect",
      name: "WalletConnect",
      type: "walletConnect",
      async connect({ withCapabilities }: { withCapabilities?: boolean } = {}) {
        const client = await init();
        if (!client.session)
          await client.connect({
            namespaces: {
              eip155: {
                chains: ["eip155:56"],
                methods: ["eth_sendTransaction", "eth_signTypedData_v4"],
                events: ["accountsChanged", "chainChanged"],
                rpcMap: { "56": rpcUrl },
              },
            },
          });
        currentChain = 56;
        const authorized = accounts();
        if (!authorized.length)
          throw new Error("Wallet did not authorize BNB Smart Chain");
        updateUri("");
        return {
          accounts: (withCapabilities
            ? authorized.map((address) => ({ address, capabilities: {} }))
            : authorized) as never,
          chainId: 56,
        };
      },
      async disconnect() {
        if (provider?.session) await provider.disconnect();
        updateUri("");
      },
      async getAccounts() {
        return accounts();
      },
      async getChainId() {
        return currentChain;
      },
      async getProvider() {
        await init();
        return bridge;
      },
      async isAuthorized() {
        await init();
        return accounts().length > 0;
      },
      async switchChain() {
        const client = await init();
        if (
          !client.session?.namespaces.eip155?.accounts.some((a) =>
            a.startsWith("eip155:56:"),
          )
        )
          throw new Error("Wallet did not authorize BNB Smart Chain");
        client.setDefaultChain("eip155:56");
        currentChain = 56;
        config.emitter.emit("change", { chainId: 56 });
        return config.chains[0];
      },
      onAccountsChanged(values) {
        config.emitter.emit("change", {
          accounts: values.map((a) => getAddress(a)),
        });
      },
      onChainChanged(value) {
        currentChain = Number(value);
        config.emitter.emit("change", { chainId: currentChain });
      },
      onDisconnect() {
        config.emitter.emit("disconnect");
      },
    };
  });
}
