import { parseAbi } from "viem";
// Minimal read/release interface, checked against the reproduced cliff deployment.
// Full compiler-generated ABI and runtime match evidence are kept separately.
export const ozV5Abi = parseAbi([
  "function owner() view returns (address)",
  "function start() view returns (uint256)",
  "function duration() view returns (uint256)",
  "function end() view returns (uint256)",
  "function cliff() view returns (uint256)",
  "function released(address token) view returns (uint256)",
  "function releasable(address token) view returns (uint256)",
  "function vestedAmount(address token, uint64 timestamp) view returns (uint256)",
  "function release(address token)",
]);
