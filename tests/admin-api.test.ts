import {afterEach,it,expect,vi} from 'vitest';
import handler from '../api/admin';
const address='0x1111111111111111111111111111111111111111';
afterEach(()=>vi.unstubAllEnvs());
function response(){let status=0;let value:any;const res={setHeader:vi.fn(),status(n:number){status=n;return this},json(v:unknown){value=v}};return{res,get status(){return status},get value(){return value}};}
function configured(){vi.stubEnv('ADMIN_WALLET_ADDRESS',address);vi.stubEnv('ADMIN_APP_ORIGIN','https://gotcar-claim-portal.vercel.app');vi.stubEnv('SPONSOR_REDIS_REST_URL','https://store.invalid');vi.stubEnv('SPONSOR_REDIS_REST_TOKEN','test-only')}
it('exposes no private configuration or history before setup',async()=>{vi.stubEnv('ADMIN_WALLET_ADDRESS','');const out=response();await handler({method:'GET',headers:{},query:{action:'history'}},out.res);expect(out.value).toEqual({ready:false,authenticated:false,error:'ADMIN_NOT_CONFIGURED'});expect(JSON.stringify(out.value)).not.toContain('store')});
it('rejects private history without a session',async()=>{configured();const out=response();await handler({method:'GET',headers:{},query:{action:'history'}},out.res);expect(out.status).toBe(401);expect(out.value.authenticated).toBe(false)});
it('rejects cross-origin requests before authentication or storage writes',async()=>{configured();const out=response();await handler({method:'POST',headers:{origin:'https://evil.invalid'},query:{},body:{action:'challenge',address}},out.res);expect(out.status).toBe(403)});
it('rejects deployment registration without an administrator session',async()=>{configured();const out=response();await handler({method:'POST',headers:{origin:'https://gotcar-claim-portal.vercel.app'},query:{},body:{action:'factory',hash:'0x'+'1'.repeat(64)}},out.res);expect(out.status).toBe(403)});
