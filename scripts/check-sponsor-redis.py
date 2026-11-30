"""Exercise the actual fee-reservation Lua against disposable local Redis.
No chain access, signing keys or financial transactions. Optional local check.
Start Redis on localhost:16379, then run python scripts/check-sponsor-redis.py.
"""
import concurrent.futures
import json
import pathlib
import re
import socket
import time

source = (pathlib.Path(__file__).resolve().parents[1] / 'server/store.ts').read_text(encoding='utf-8')
script = re.search(r'export const commitTransaction = `([\s\S]*?)`;', source)[1]

def command(*args):
    data = [str(value).encode() for value in args]
    wire = b'*%d\r\n' % len(data) + b''.join(b'$%d\r\n' % len(v) + v + b'\r\n' for v in data)
    with socket.create_connection(('127.0.0.1', 16379), timeout=3) as sock:
        sock.sendall(wire)
        stream = sock.makefile('rb')
        line = stream.readline().rstrip(b'\r\n')
        if line[:1] == b'-': raise RuntimeError(line.decode())
        if line[:1] == b':': return int(line[1:])
        if line[:1] == b'$':
            n = int(line[1:]); return None if n < 0 else stream.read(n).decode()
        return line[1:].decode()

keys = ['test:lock', 'test:active', 'test:job', 'test:budget', 'test:quota']
def reset(deadline=None):
    command('DEL', *keys)
    command('SET', keys[0], 'lease')
    command('SET', keys[2], json.dumps({'state': 'challenge', 'intent': {'deadline': deadline or int(time.time()) + 300}}))

def commit(cost=100, budget=1000, lease='lease'):
    return command('EVAL', script, 5, *keys, lease, json.dumps({'state': 'signed', 'hash': 'test-hash', 'raw': 'test-bytes'}), cost, budget, 5)

reset(); assert commit() == 'OK'
assert command('TTL', keys[1]) == -1, 'active transaction must not expire'
assert json.loads(command('GET', keys[2]))['state'] == 'signed'
assert commit() == 'busy', 'replay cannot reserve or broadcast again'
assert command('GET', keys[3]) == '100'

reset(); assert commit(1001) == 'budget'
assert command('GET', keys[1]) is None
reset(); assert commit(lease='expired-worker') == 'busy'
reset(int(time.time()) - 1); assert commit() == 'expired'
reset(); command('SET', keys[4], 5); assert commit() == 'limit'

reset()
with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
    results = list(pool.map(lambda _: commit(), range(24)))
assert results.count('OK') == 1, results
assert command('GET', keys[3]) == '100', 'only one fee reservation'
command('DEL', *keys)
print('Redis 7: durable signed transaction, replay, budget, fencing, expiry, quota and 24 concurrent attempts PASS')
