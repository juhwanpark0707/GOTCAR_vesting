// Upstash-compatible Redis REST. No process-local state: Vercel instances share
// challenges, the sponsor nonce lock, signed transactions and fee reservations.
export class SponsorStore {
  constructor(private url: string, private token: string) {}
  async command<T = unknown>(...command: (string | number)[]): Promise<T> {
    const response = await fetch(this.url, {
      method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(command), signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Sponsor store unavailable');
    const value = await response.json() as { result: T; error?: string };
    if (value.error) throw new Error('Sponsor store unavailable');
    return value.result;
  }
  async get<T>(key: string): Promise<T | null> {
    const value = await this.command<string | null>('GET', key);
    return value ? JSON.parse(value) as T : null;
  }
  async put(key: string, value: unknown, seconds = 604800) {
    await this.command('SET', key, JSON.stringify(value), 'EX', seconds);
  }
  async lock(value: string) {
    return await this.command('SET', 'gotcar:sponsor:lock', value, 'NX', 'EX', 180) === 'OK';
  }
  async unlock(value: string) {
    await this.command('EVAL', "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0", 1, 'gotcar:sponsor:lock', value);
  }
  async throttle(key: string, limit: number, seconds: number) {
    const count = await this.command<number>('EVAL', "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return n", 1, key, seconds);
    if (count > limit) throw new Error('Sponsor rate limit');
  }
}

// Atomically fences expired lock holders, consumes a challenge, reserves the
// daily fee budget, and records the EXACT signed transaction before broadcast.
// The active transaction has no TTL. An uncertain broadcast must be reconciled,
// never discarded just because a worker crashed or a request timed out.
export const commitTransaction = `
if redis.call('GET',KEYS[1])~=ARGV[1] then return 'busy' end
if redis.call('EXISTS',KEYS[2])==1 then return 'busy' end
local job=cjson.decode(redis.call('GET',KEYS[3]) or '{}')
if job.state~='challenge' then return 'used' end
local now=tonumber(redis.call('TIME')[1])
if tonumber(job.intent.deadline)<now then return 'expired' end
local cost=tonumber(ARGV[3])
if tonumber(redis.call('GET',KEYS[4]) or '0')+cost>tonumber(ARGV[4]) then return 'budget' end
if tonumber(redis.call('GET',KEYS[5]) or '0')>=tonumber(ARGV[5]) then return 'limit' end
redis.call('INCRBY',KEYS[4],cost); redis.call('EXPIRE',KEYS[4],172800)
redis.call('INCR',KEYS[5]); redis.call('EXPIRE',KEYS[5],172800)
redis.call('SET',KEYS[2],ARGV[2])
redis.call('SET',KEYS[3],ARGV[2])
return 'OK'
`;
