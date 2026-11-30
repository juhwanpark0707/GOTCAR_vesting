import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useWalletClient } from "wagmi";
import {
  erc20Abi,
  formatEther,
  isAddressEqual,
  parseEventLogs,
  type Hash,
} from "viem";
import { bsc } from "viem/chains";
import { config, publicClient } from "../config/network";
import { tokenAddress } from "../config/token";
import { vestingContracts, type Allocation } from "../config/vestingContracts";
import { readVesting, type VestingSnapshot } from "../contracts/adapters/ozV5";
import { ozV5Abi } from "../contracts/abi/ozV5";
import { sponsorAvailable, sponsorRequest, checkedIntent } from '../sponsorClient';
import { sponsorAddress, type ClaimIntent } from '../config/sponsor';

type Review = {
  item: Allocation;
  snapshot: VestingSnapshot;
  fee: string;
  account: `0x${string}`;
  sponsored?: boolean;
};
type Pending = {
  hash?: Hash;
  sponsorId?: string;
  account: `0x${string}`;
  contract: `0x${string}`;
  token: `0x${string}`;
};
const pendingKey = "gotcar-pending-claim-v1";
function loadPending(): Pending | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey) || "null");
    if (
      value &&
      ((value.hash && /^0x[\da-f]{64}$/i.test(value.hash)) ||
        (value.sponsorId && /^0x[\da-f]{64}$/i.test(value.sponsorId))) &&
      [value.account, value.contract, value.token].every((v) =>
        /^0x[\da-f]{40}$/i.test(v),
      )
    )
      return value;
  } catch {
    /* no persisted transaction */
  }
}
export function useClaim(onSuccess: () => void) {
  const { address } = useConnection();
  const { data: wallet } = useWalletClient();
  const [pending, setPending] = useState<Pending | undefined>(loadPending);
  const mutex = useRef(!!pending);
  const submissionLock = useRef(!!pending);
  const [stage, setStage] = useState<
    "idle" | "checking" | "signature" | "pending" | "success" | "error"
  >(pending ? "pending" : "idle");
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState<unknown>();
  const [hash, setHash] = useState<Hash | undefined>(pending?.hash);
  const [received, setReceived] = useState<bigint>();
  const sponsorship = useQuery({ queryKey: ['sponsor-available'], queryFn: sponsorAvailable, staleTime: 60_000 });
  const busy =
    stage === "checking" || stage === "signature" || stage === "pending";
  const receiptQuery = useQuery({
    queryKey: ["claim-receipt", pending?.sponsorId, pending?.hash],
    enabled: !!pending,
    retry: false,
    refetchInterval: 10_000,
    queryFn: async () => {
      let txHash = pending!.hash;
      if (pending!.sponsorId) {
        let status: { state: string; hash?: Hash } | undefined;
        try { status = await sponsorRequest(undefined, pending!.sponsorId); }
        catch (error) { if (!txHash) throw error; }
        if (status?.state === 'failed') return { status: 'reverted' as const, logs: [] };
        txHash = status?.hash || txHash;
        if (!txHash) return null;
        if (txHash !== pending!.hash) {
          const next = { ...pending!, hash: txHash };
          localStorage.setItem(pendingKey, JSON.stringify(next));
          setPending(next); setHash(txHash);
        }
      }
      if (!txHash) return null;
      return publicClient.waitForTransactionReceipt({
        hash: txHash,
        confirmations: 2,
        timeout: 25_000,
        onReplaced: (replacement) => {
          const next = { ...pending!, hash: replacement.transaction.hash };
          localStorage.setItem(pendingKey, JSON.stringify(next));
          setHash(next.hash);
          setPending(next);
        },
      });
    },
  });
  useEffect(() => {
    if (!pending || !receiptQuery.data) return;
    const receipt = receiptQuery.data;
    localStorage.removeItem(pendingKey);
    setPending(undefined);
    mutex.current = false;
    submissionLock.current = false;
    if (receipt.status !== "success") {
      setError(new Error("Transaction failed"));
      setStage("error");
      return;
    }
    const logs = parseEventLogs({
      abi: erc20Abi,
      eventName: "Transfer",
      logs: receipt.logs,
      strict: true,
    });
    const amount = logs
      .filter(
        (log) =>
          isAddressEqual(log.address, pending.token) &&
          isAddressEqual(log.args.from, pending.contract) &&
          isAddressEqual(log.args.to, pending.account),
      )
      .reduce((sum, log) => sum + log.args.value, 0n);
    if (amount === 0n) {
      setError(new Error("Transaction failed: no matching GOTCAR transfer"));
      setStage("error");
      return;
    }
    setReceived(amount);
    setStage("success");
    onSuccess();
  }, [receiptQuery.data, pending, onSuccess]);
  async function checkSession(account: `0x${string}`) {
    const current = config.state.connections.get(config.state.current || "");
    if (
      !wallet ||
      config.state.status !== "connected" ||
      !current ||
      current.chainId !== 56 ||
      !isAddressEqual(current.accounts[0], account) ||
      (await wallet.getChainId()) !== 56 ||
      !isAddressEqual((await wallet.getAddresses())[0], account)
    )
      throw new Error("Wallet or network changed");
  }
  async function prepare(item: Allocation) {
    if (mutex.current || !address || !wallet) return;
    mutex.current = true;
    setStage("checking");
    setError(undefined);
    setHash(undefined);
    setReceived(undefined);
    try {
      if (!vestingContracts.includes(item) || !tokenAddress)
        throw new Error("Contract verification pending");
      await checkSession(address);
      const snapshot = await readVesting(item, address);
      if (snapshot.claimable === 0n) throw new Error("No tokens");
      const sponsored = await sponsorAvailable();
      const params = {
        address: item.contractAddress,
        abi: ozV5Abi,
        functionName: "release" as const,
        args: [tokenAddress] as const,
        account: sponsored ? sponsorAddress : address,
      };
      await publicClient.simulateContract(params);
      const [gas, gasPrice] = await Promise.all([
        publicClient.estimateContractGas(params),
        publicClient.getGasPrice(),
      ]);
      await checkSession(address);
      setReview({
        item,
        snapshot,
        account: address,
        sponsored,
        fee: formatEther((gas * gasPrice * 120n) / 100n),
      });
      setStage("idle");
    } catch (e) {
      setError(e);
      setStage("error");
      mutex.current = false;
    }
  }
  function cancel() {
    if (submissionLock.current) return;
    setReview(undefined);
    mutex.current = false;
  }
  async function submit() {
    if (
      !review ||
      !wallet ||
      !mutex.current ||
      submissionLock.current ||
      busy ||
      !tokenAddress
    )
      return;
    submissionLock.current = true;
    const selected = review;
    let submitted = false;
    setStage("checking");
    setReview(undefined);
    try {
      await checkSession(selected.account);
      const snapshot = await readVesting(selected.item, selected.account);
      if (snapshot.claimable === 0n) throw new Error("No tokens");
      if (selected.sponsored) {
        const challenge = await sponsorRequest<{ id: string; intent: ClaimIntent }>({
          action: 'challenge', beneficiary: selected.account, allocationId: selected.item.id,
        });
        const typedData = checkedIntent(challenge.intent, challenge.id, selected.item, selected.account);
        await checkSession(selected.account);
        setStage('signature');
        const signature = await wallet.signTypedData({ ...typedData, account: selected.account });
        await checkSession(selected.account);
        const next: Pending = { sponsorId: challenge.id, account: selected.account,
          contract: selected.item.contractAddress, token: tokenAddress };
        // Persist before POST. Even if the response is lost, polling recovers the
        // exact transaction; never silently fall back to charging the investor.
        localStorage.setItem(pendingKey, JSON.stringify(next));
        submitted = true; setPending(next); setStage('pending');
        try {
          const result = await sponsorRequest<{ hash?: Hash }>({ action: 'claim', id: challenge.id, signature });
          if (result.hash) {
            next.hash = result.hash;
            localStorage.setItem(pendingKey, JSON.stringify(next));
            setPending({ ...next }); setHash(result.hash);
          }
        } catch { /* retain pending ID until server can determine the outcome */ }
        return;
      }
      const { request } = await publicClient.simulateContract({
        address: selected.item.contractAddress,
        abi: ozV5Abi,
        functionName: "release",
        args: [tokenAddress],
        account: selected.account,
      });
      await checkSession(selected.account);
      setStage("signature");
      const txHash = await wallet.writeContract({ ...request, chain: bsc });
      submitted = true;
      const next: Pending = {
        hash: txHash,
        account: selected.account,
        contract: selected.item.contractAddress,
        token: tokenAddress,
      };
      setHash(txHash);
      setStage("pending");
      setPending(next);
      try {
        localStorage.setItem(pendingKey, JSON.stringify(next));
      } catch {
        /* retain in-memory pending lock */
      }
    } catch (e) {
      if (!submitted) {
        setError(e);
        setStage("error");
        mutex.current = false;
        submissionLock.current = false;
      }
    } finally {
      // A submitted transaction stays locked until a receipt is confirmed, including
      // RPC timeouts and reloads. Only errors before submission release the lock.
      if (config.state.status !== "connected") setReview(undefined);
    }
  }
  return {
    stage,
    busy: busy || !!review,
    review,
    hash,
    received,
    error,
    prepare,
    submit,
    cancel,
    sponsored: sponsorship.data === true,
  };
}
