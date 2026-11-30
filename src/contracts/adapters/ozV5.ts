import { erc20Abi, isAddressEqual, keccak256, type Address } from "viem";
import { publicClient } from "../../config/network";
import { tokenAddress, tokenRuntimeCodeHash } from "../../config/token";
import type { Allocation } from "../../config/vestingContracts";
import { ozV5Abi } from "../abi/ozV5";
import { balances, requireBeneficiary, requireReviewed } from "../policy";
export async function readVesting(item: Allocation, wallet: Address) {
  requireReviewed(item);
  if (!tokenAddress)
    throw new Error("Official GOTCAR token address has not been configured.");
  if ((await publicClient.getChainId()) !== 56)
    throw new Error("RPC is not connected to BNB Smart Chain.");
  const block = await publicClient.getBlock();
  const blockNumber = block.number;
  const code = await publicClient.getCode({
    address: item.contractAddress,
    blockNumber,
  });
  if (
    !code ||
    code === "0x" ||
    keccak256(code) !== item.verification!.runtimeCodeHash
  )
    throw new Error(
      "Deployed contract bytecode does not match the reviewed deployment.",
    );
  const tokenCode = await publicClient.getCode({
    address: tokenAddress,
    blockNumber,
  });
  if (!tokenCode || keccak256(tokenCode) !== tokenRuntimeCodeHash)
    throw new Error("Official token bytecode mismatch. Claim blocked.");
  const read = <T extends "owner" | "start" | "duration" | "end">(
    functionName: T,
  ) =>
    publicClient.readContract({
      address: item.contractAddress,
      abi: ozV5Abi,
      functionName,
      blockNumber,
    });
  const [
    owner,
    start,
    duration,
    end,
    released,
    claimable,
    balance,
    decimals,
    symbol,
    cliff,
  ] = await Promise.all([
    read("owner"),
    read("start"),
    read("duration"),
    read("end"),
    publicClient.readContract({
      address: item.contractAddress,
      abi: ozV5Abi,
      functionName: "released",
      args: [tokenAddress],
      blockNumber,
    }),
    publicClient.readContract({
      address: item.contractAddress,
      abi: ozV5Abi,
      functionName: "releasable",
      args: [tokenAddress],
      blockNumber,
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [item.contractAddress],
      blockNumber,
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "decimals",
      blockNumber,
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "symbol",
      blockNumber,
    }),
    item.contractType === "reviewed-oz-v5-cliff"
      ? publicClient.readContract({
          address: item.contractAddress,
          abi: ozV5Abi,
          functionName: "cliff",
          blockNumber,
        })
      : Promise.resolve(undefined),
  ]);
  requireBeneficiary(item.beneficiary, owner, wallet);
  if (
    !isAddressEqual(owner, wallet) ||
    symbol !== "GOTCAR" ||
    decimals > 36 ||
    end !== start + duration ||
    end > 8640000000000n ||
    (cliff !== undefined && (cliff < start || cliff > end))
  )
    throw new Error("Unexpected token or schedule data. Claim blocked.");
  return {
    ...balances(balance, released, claimable),
    owner,
    start,
    end,
    duration,
    cliff,
    decimals,
    symbol,
    blockNumber,
    timestamp: block.timestamp,
  };
}
export type VestingSnapshot = Awaited<ReturnType<typeof readVesting>>;
export async function readAtTime(
  item: Allocation,
  wallet: Address,
  timestamp: bigint,
) {
  const snapshot = await readVesting(item, wallet);
  if (timestamp < snapshot.timestamp || timestamp > 2n ** 64n - 1n)
    throw new Error("future-time-required");
  const vested = await publicClient.readContract({
    address: item.contractAddress,
    abi: ozV5Abi,
    functionName: "vestedAmount",
    args: [tokenAddress!, timestamp],
    blockNumber: snapshot.blockNumber,
  });
  if (vested < snapshot.released || vested > snapshot.total)
    throw new Error("Unexpected vested amount");
  return {
    vested,
    available: vested - snapshot.released,
    decimals: snapshot.decimals,
    timestamp,
    blockNumber: snapshot.blockNumber,
  };
}
