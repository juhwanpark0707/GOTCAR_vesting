import { resolveAllocation } from "./registry.js";
import { createHash, randomBytes } from 'node:crypto';
import { createPublicClient, encodeFunctionData, http, isAddressEqual, keccak256, parseEther, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bsc } from 'viem/chains';
import { vestingContracts } from '../src/config/vestingContracts.js';
import { ozV5Abi } from '../src/contracts/abi/ozV5.js';
import { claimTypedData, sponsorAddress, sponsoredToken, sponsoredTokenHash, type ClaimIntent } from '../src/config/sponsor.js';
import { SponsorStore, commitTransaction } from './store.js';

export type Job = { id: string; intent: ClaimIntent; state: 'challenge' | 'signed' | 'confirmed' | 'failed'; hash?: Hex; raw?: Hex; nonce?: number };
const activeKey = 'gotcar:sponsor:active';
const jobKey = (id: string) => `gotcar:sponsor:job:${id}`;
const random = () => `0x${randomBytes(32).toString('hex')}` as Hex;
const feeLimit = parseEther('0.0002');
const dailyGwei = 2_000_000; // 0.002 BNB/day, conservative full gas-limit reservations
const reserve = parseEther('0.001');
const addressPattern = /^0x[\da-f]{40}$/i;
export function normalizeSigningKey(value?: string): Hex | undefined {
  const text = value?.trim() || '';
  if (!/^(?:0x)?[\da-f]{64}$/i.test(text)) return undefined;
  return `0x${text.replace(/^0x/i, '')}`;
}
// Public diagnostics are fixed codes only. Never return input values, derived
// addresses for mismatched keys, provider errors, or any part of a secret.
export function configurationStatus(env: NodeJS.ProcessEnv) {
  if (env.SPONSOR_ENABLED?.trim() !== 'true') return 'disabled';
  const origin = env.SPONSOR_APP_ORIGIN?.trim();
  try { if (new URL(origin || '').origin !== origin) return 'origin_invalid'; }
  catch { return 'origin_invalid'; }
  try { if (new URL(env.SPONSOR_REDIS_REST_URL?.trim() || '').protocol !== 'https:') return 'redis_configuration_invalid'; }
  catch { return 'redis_configuration_invalid'; }
  if (!env.SPONSOR_REDIS_REST_TOKEN?.trim()) return 'redis_configuration_invalid';
  const key = normalizeSigningKey(env.SPONSOR_PRIVATE_KEY);
  if (!key) return 'signing_key_format_invalid';
  try {
    if (!isAddressEqual(privateKeyToAccount(key).address, sponsorAddress)) return 'signer_address_mismatch';
  } catch { return 'signing_key_invalid'; }
  return 'ready';
}
export function configured(env: NodeJS.ProcessEnv) {
  return configurationStatus(env) === 'ready';
}

export function createSponsor(env: NodeJS.ProcessEnv) {
  if (!configured(env)) throw new Error('Sponsor unavailable');
  const account = privateKeyToAccount(normalizeSigningKey(env.SPONSOR_PRIVATE_KEY)!);
  const client = createPublicClient({ chain: bsc, transport: http(env.SPONSOR_BSC_RPC_URL || 'https://bsc-dataseed.bnbchain.org', { timeout: 8000, retryCount: 0 }) });
  const store = new SponsorStore(env.SPONSOR_REDIS_REST_URL!.trim(), env.SPONSOR_REDIS_REST_TOKEN!.trim());
  const origin = env.SPONSOR_APP_ORIGIN!.trim();

  async function verifyContract(intent: ClaimIntent) {
    const allocationId = vestingContracts.find(a=>isAddressEqual(a.contractAddress,intent.contract))?.id || 'factory-'+intent.contract.toLowerCase();
    const item = await resolveAllocation(env, allocationId, intent.beneficiary);
    if (!item || !item.enabled || !item.verification?.reviewed || item.contractType==='unverified' || !isAddressEqual(item.contractAddress,intent.contract) || intent.audience !== origin) throw new Error('Sponsor verification failed');
    if (await client.getChainId() !== 56) throw new Error('Sponsor verification failed');
    const blockNumber = await client.getBlockNumber();
    const [code, tokenCode, owner, amount] = await Promise.all([
      client.getCode({ address: item.contractAddress, blockNumber }),
      client.getCode({ address: sponsoredToken, blockNumber }),
      client.readContract({ address: item.contractAddress, abi: ozV5Abi, functionName: 'owner', blockNumber }),
      client.readContract({ address: item.contractAddress, abi: ozV5Abi, functionName: 'releasable', args: [sponsoredToken], blockNumber }),
    ]);
    if (!code || !tokenCode || keccak256(code) !== item.verification!.runtimeCodeHash ||
      keccak256(tokenCode) !== sponsoredTokenHash || !isAddressEqual(owner, intent.beneficiary)) throw new Error('Sponsor verification failed');
    if (amount === 0n) throw new Error('No tokens');
    return item;
  }

  async function reconcile(lock: string) {
    const active = await store.get<Job>(activeKey);
    if (!active?.hash || !active.raw) return;
    // Do not turn RPC errors or a dropped transaction into permission to send a
    // fresh nonce. The same signed bytes can be safely rebroadcast indefinitely.
    let receipt;
    try { receipt = await client.getTransactionReceipt({ hash: active.hash }); }
    catch { /* unknown broadcast / pending */ }
    if (receipt) {
      const head = await client.getBlockNumber();
      if (head < receipt.blockNumber + 1n) throw new Error('Sponsor busy');
      active.state = receipt.status === 'success' ? 'confirmed' : 'failed';
      delete active.raw;
      await finish(active, lock);
      return;
    }
    // Detect an externally replaced nonce only at a confirmed block.
    const head = await client.getBlockNumber();
    const confirmedNonce = await client.getTransactionCount({ address: sponsorAddress, blockNumber: head > 2n ? head - 2n : 0n });
    if (confirmedNonce > active.nonce!) {
      active.state = 'failed'; delete active.raw;
      await finish(active, lock);
      return;
    }
    try { await client.sendRawTransaction({ serializedTransaction: active.raw }); } catch { /* retain durable active transaction */ }
    throw new Error('Sponsor busy');
  }
  async function finish(job: Job, lock: string) {
    const result = await store.command('EVAL', `
      if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end
      local current=cjson.decode(redis.call('GET',KEYS[2]) or '{}')
      if current.id~=ARGV[2] then return 0 end
      redis.call('SET',KEYS[3],ARGV[3],'EX',604800)
      redis.call('DEL',KEYS[2]); return 1`,
      3, 'gotcar:sponsor:lock', activeKey, jobKey(job.id), lock, job.id, JSON.stringify(job));
    if (result !== 1) throw new Error('Sponsor busy');
  }

  return {
    async status(id: string) {
      if (!/^0x[\da-f]{64}$/i.test(id)) throw new Error('Sponsor invalid request');
      let job = await store.get<Job>(jobKey(id));
      if (!job) throw new Error('Sponsor invalid request');
      if (job.state === 'signed') {
        const lock = random();
        if (await store.lock(lock)) {
          try { await reconcile(lock); } catch { /* pending or RPC failure: retain hash */ }
          finally { await store.unlock(lock).catch(() => undefined); }
          job = await store.get<Job>(jobKey(id)) || job;
        }
      }
      // Grace period exceeds the maximum worker lease. A fenced worker cannot
      // subsequently commit an expired challenge after this becomes terminal.
      const state = job.state === 'challenge' && Date.now() / 1000 > job.intent.deadline + 190 ? 'failed' : job.state;
      return { id, state, hash: job.hash };
    },
    async challenge(beneficiary: string, allocationId: string, ip: string) {
      if (!addressPattern.test(beneficiary)) throw new Error('Sponsor invalid request');
      const item = await resolveAllocation(env, allocationId, beneficiary as Address);
      if (!item) throw new Error('Sponsor verification failed');
      const hour = Math.floor(Date.now() / 3600000);
      await store.throttle(`gotcar:sponsor:ip:${hour}:${createHash('sha256').update(ip).digest('hex')}`, 40, 3700);
      await store.throttle(`gotcar:sponsor:challenge:${hour}:${beneficiary.toLowerCase()}`, 20, 3700);
      const id = random();
      const intent: ClaimIntent = { beneficiary: beneficiary as Address, contract: item.contractAddress,
        nonce: id, deadline: Math.floor(Date.now() / 1000) + 300, audience: origin };
      await verifyContract(intent);
      await store.put(jobKey(id), { id, intent, state: 'challenge' } satisfies Job);
      return { id, intent };
    },
    async claim(id: string, signature: Hex) {
      if (!/^0x[\da-f]{64}$/i.test(id) || !/^0x[\da-f]{2,8192}$/i.test(signature)) throw new Error('Sponsor invalid request');
      const job = await store.get<Job>(jobKey(id));
      if (!job) throw new Error('Sponsor invalid request');
      if (job.state !== 'challenge') return { id, state: job.state, hash: job.hash };
      if (job.intent.deadline < Date.now() / 1000) throw new Error('Sponsor request expired');
      if (!await client.verifyTypedData({ ...claimTypedData(job.intent), address: job.intent.beneficiary, signature })) throw new Error('Sponsor verification failed');
      const lock = random();
      if (!await store.lock(lock)) throw new Error('Sponsor busy');
      try {
        // Another server may have completed this exact challenge while we waited.
        const current = await store.get<Job>(jobKey(id));
        if (current?.state !== 'challenge') return { id, state: current?.state, hash: current?.hash };
        await reconcile(lock);
        await verifyContract(job.intent);
        const [nonce, pendingNonce, gasPrice, balance] = await Promise.all([
          client.getTransactionCount({ address: sponsorAddress, blockTag: 'latest' }),
          client.getTransactionCount({ address: sponsorAddress, blockTag: 'pending' }),
          client.getGasPrice(), client.getBalance({ address: sponsorAddress }),
        ]);
        if (nonce !== pendingNonce) throw new Error('Sponsor busy');
        if (gasPrice > 5_000_000_000n) throw new Error('Sponsor fee limit');
        const params = { address: job.intent.contract, abi: ozV5Abi, functionName: 'release' as const, args: [sponsoredToken] as const, account: sponsorAddress };
        await client.simulateContract(params);
        const gas = (await client.estimateContractGas(params)) * 120n / 100n;
        const fee = gas * gasPrice;
        if (gas > 200_000n || fee > feeLimit || balance < fee + reserve) throw new Error('Sponsor fee limit');
        const raw = await account.signTransaction({ chainId: 56, type: 'legacy', to: job.intent.contract,
          value: 0n, data: encodeFunctionData(params), nonce, gas, gasPrice });
        const signed: Job = { ...job, state: 'signed', raw, nonce, hash: keccak256(raw) };
        const day = Math.floor(Date.now() / 86400000);
        const result = await store.command<string>('EVAL', commitTransaction, 5, 'gotcar:sponsor:lock', activeKey, jobKey(id),
          `gotcar:sponsor:budget:${day}`, `gotcar:sponsor:claims:${day}:${job.intent.beneficiary.toLowerCase()}`,
          lock, JSON.stringify(signed), ((fee + 999999999n) / 1000000000n).toString(), dailyGwei, 5);
        if (result !== 'OK') throw new Error('Sponsor limit or busy');
        // Never roll back the durable record if the broadcast response is lost.
        try { await client.sendRawTransaction({ serializedTransaction: raw }); } catch { /* status/reconciliation retries same hash */ }
        return { id, state: 'signed', hash: signed.hash };
      } finally { await store.unlock(lock).catch(() => undefined); }
    },
  };
}
