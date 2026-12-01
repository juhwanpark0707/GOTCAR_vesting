import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
  data: new Map<string, unknown>(), locked: false, commitResult: 'OK',
  chain: vi.fn(), code: vi.fn(), read: vi.fn(), verify: vi.fn(), nonce: vi.fn(),
  gasPrice: vi.fn(), balance: vi.fn(), simulate: vi.fn(), estimate: vi.fn(),
  broadcast: vi.fn(), receipt: vi.fn(), block: vi.fn(), sign: vi.fn(),
  signer: '0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe',
}));
vi.mock('viem', async original => {
  const actual = await original<typeof import('viem')>();
  return { ...actual,
    keccak256: (value: `0x${string}`) => value === '0x6000' ? '0x8e387e418f537664399ad1d9d28c8028b2dac462a229825d92420899f413c387' :
      value === '0x6001' ? '0xb2d87e309fe5ed223def0daa1261f03fc46082aa277885e10ffb8b3b03cee8f8' : actual.keccak256(value),
    createPublicClient: () => ({ getChainId: mock.chain, getCode: mock.code, readContract: mock.read,
      getBlockNumber: mock.block, verifyTypedData: mock.verify, getTransactionCount: mock.nonce,
      getGasPrice: mock.gasPrice, getBalance: mock.balance, simulateContract: mock.simulate,
      estimateContractGas: mock.estimate, sendRawTransaction: mock.broadcast, getTransactionReceipt: mock.receipt }),
  };
});
vi.mock('viem/accounts', () => ({ privateKeyToAccount: () => ({ address: mock.signer, signTransaction: mock.sign }) }));
vi.mock('../server/store.js', () => ({
  commitTransaction: 'commit',
  SponsorStore: class {
    async get(key: string) { return structuredClone(mock.data.get(key) || null); }
    async put(key: string, value: unknown) { mock.data.set(key, structuredClone(value)); }
    async throttle() {}
    async lock() { if (mock.locked) return false; mock.locked = true; return true; }
    async unlock() { mock.locked = false; }
    async command(...args: (string | number)[]) {
      if (args[1] === 'commit') {
        if (mock.commitResult !== 'OK') return mock.commitResult;
        const signed = JSON.parse(String(args[9]));
        mock.data.set(String(args[4]), signed); mock.data.set(String(args[5]), signed);
        return 'OK';
      }
      return 1;
    }
  },
}));
import { configured, configurationStatus, normalizeSigningKey, createSponsor } from '../server/sponsor';
const beneficiary = '0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5';
const env = { SPONSOR_ENABLED: 'true', SPONSOR_APP_ORIGIN: 'https://gotcar-claim-portal.vercel.app',
  SPONSOR_PRIVATE_KEY: `0x${'0'.repeat(64)}`, // deliberately invalid test placeholder; signer is mocked
  SPONSOR_REDIS_REST_URL: 'https://redis.invalid', SPONSOR_REDIS_REST_TOKEN: 'mock' };
beforeEach(() => {
  vi.resetAllMocks(); mock.data.clear(); mock.locked = false; mock.commitResult = 'OK';
  mock.signer = '0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe';
  mock.chain.mockResolvedValue(56); mock.block.mockResolvedValue(100n);
  mock.code.mockImplementation(({ address }: { address: string }) => Promise.resolve(address.startsWith('0x499') ? '0x6000' : '0x6001'));
  mock.read.mockImplementation(({ functionName }: { functionName: string }) => Promise.resolve(functionName === 'owner' ? beneficiary : 3_000_000n));
  mock.verify.mockResolvedValue(true); mock.nonce.mockResolvedValue(10);
  mock.gasPrice.mockResolvedValue(50_000_000n); mock.balance.mockResolvedValue(10n ** 18n);
  mock.estimate.mockResolvedValue(60_000n); mock.sign.mockResolvedValue('0x1234');
  mock.broadcast.mockResolvedValue('0xhash'); mock.receipt.mockRejectedValue(new Error('not yet mined'));
});
async function challenge() { const service = createSponsor(env); return { service, request: await service.challenge(beneficiary, 'allocation-001', 'test-ip') }; }
it('accepts wallet exports with or without a hex prefix and trims pasted whitespace', () => {
  const bare = 'a'.repeat(64);
  expect(normalizeSigningKey(` \n${bare}\r\n`)).toBe(`0x${bare}`);
  expect(normalizeSigningKey(`0x${bare}`)).toBe(`0x${bare}`);
  expect(normalizeSigningKey(`0X${bare}`)).toBe(`0x${bare}`);
  expect(normalizeSigningKey(`"${bare}"`)).toBeUndefined();
  expect(normalizeSigningKey('seed phrase is not a private key')).toBeUndefined();
  expect(configured({ ...env, SPONSOR_PRIVATE_KEY: bare })).toBe(true);
});
it('reports only fixed configuration codes, never secret values or mismatched addresses', () => {
  expect(configurationStatus({ ...env, SPONSOR_PRIVATE_KEY: 'invalid' })).toBe('signing_key_format_invalid');
  expect(configurationStatus({ ...env, SPONSOR_REDIS_REST_URL: 'not-a-url' })).toBe('redis_configuration_invalid');
  mock.signer = '0x1111111111111111111111111111111111111111';
  expect(configurationStatus(env)).toBe('signer_address_mismatch');
});
it('fails closed with missing configuration, disabled flag or a mismatched signer address', () => {
  expect(configured({})).toBe(false);
  expect(configured({ ...env, SPONSOR_ENABLED: 'false' })).toBe(false);
  mock.signer = '0x1111111111111111111111111111111111111111';
  expect(configured(env)).toBe(false);
});
it('rejects an unregistered beneficiary and forged authorization before signing', async () => {
  const service = createSponsor(env);
  await expect(service.challenge('0x1111111111111111111111111111111111111111', 'allocation-001', 'ip')).rejects.toThrow('verification');
  const { request } = await challenge(); mock.verify.mockResolvedValue(false);
  await expect(service.claim(request.id, '0xab')).rejects.toThrow('verification');
  expect(mock.sign).not.toHaveBeenCalled(); expect(mock.broadcast).not.toHaveBeenCalled();
});
it.each(['chain', 'bytecode', 'owner', 'zero', 'pendingNonce', 'fee', 'reserve'])('blocks unsafe %s state before signing or broadcasting', async reason => {
  const { service, request } = await challenge();
  if (reason === 'chain') mock.chain.mockResolvedValue(1);
  if (reason === 'bytecode') mock.code.mockResolvedValue('0x6002');
  if (reason === 'owner') mock.read.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'owner' ? mock.signer : 1n));
  if (reason === 'zero') mock.read.mockImplementation(({ functionName }) => Promise.resolve(functionName === 'owner' ? beneficiary : 0n));
  if (reason === 'pendingNonce') mock.nonce.mockImplementation(({ blockTag }) => Promise.resolve(blockTag === 'pending' ? 11 : 10));
  if (reason === 'fee') mock.gasPrice.mockResolvedValue(6_000_000_000n);
  if (reason === 'reserve') mock.balance.mockResolvedValue(1n);
  await expect(service.claim(request.id, '0xab')).rejects.toThrow();
  expect(mock.sign).not.toHaveBeenCalled(); expect(mock.broadcast).not.toHaveBeenCalled();
});
it('persists signed transaction before broadcast and recovers the same hash after a lost RPC response/restart', async () => {
  const { service, request } = await challenge();
  mock.broadcast.mockImplementation(async () => {
    expect(mock.data.get('gotcar:sponsor:active')).toMatchObject({ id: request.id, raw: '0x1234', state: 'signed' });
    throw new Error('RPC timeout');
  });
  const first = await service.claim(request.id, '0xab');
  const restarted = createSponsor(env);
  expect(await restarted.claim(request.id, '0xab')).toEqual(first);
  const status = await restarted.status(request.id);
  expect(status.hash).toBe(first.hash); expect(status).not.toHaveProperty('raw');
  expect(mock.sign).toHaveBeenCalledTimes(1);
  expect(mock.broadcast).toHaveBeenCalledTimes(2);
  expect(mock.broadcast.mock.calls[1][0]).toEqual(mock.broadcast.mock.calls[0][0]);
});
it('does not broadcast when durable budget reservation or lock fencing fails', async () => {
  const { service, request } = await challenge(); mock.commitResult = 'budget';
  await expect(service.claim(request.id, '0xab')).rejects.toThrow();
  expect(mock.broadcast).not.toHaveBeenCalled();
});
it('does not sign while another worker owns the sponsor lock', async () => {
  const { service, request } = await challenge(); mock.locked = true;
  await expect(service.claim(request.id, '0xab')).rejects.toThrow('busy');
  expect(mock.sign).not.toHaveBeenCalled();
});
