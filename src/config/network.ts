import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { gotcarWalletConnect } from "../walletConnect";
import { bsc } from "wagmi/chains";
import { createPublicClient } from "viem";
export const rpcUrl =
  import.meta.env.VITE_BSC_RPC_URL || "https://bsc-dataseed.bnbchain.org";
const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
export const config = createConfig({
  chains: [bsc],
  connectors: [
    injected(),
    ...(projectId ? [gotcarWalletConnect(projectId, rpcUrl)] : []),
  ],
  transports: { [bsc.id]: http(rpcUrl) },
});
export const publicClient = createPublicClient({
  chain: bsc,
  transport: http(rpcUrl, { timeout: 15_000, retryCount: 1 }),
});
export const explorer = (address: string) =>
  `https://bscscan.com/address/${address}`;
