import { configured, configurationStatus, createSponsor } from '../server/sponsor.js';
import { sponsorAddress } from '../src/config/sponsor.js';

// Standard Vercel Node function; types intentionally avoid a browser/server SDK.
type Request = { method?: string; headers: Record<string, string | string[] | undefined>; query: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { setHeader(name: string, value: string): void; status(code: number): Response; json(value: unknown): void };
export const config = { maxDuration: 60 };
export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const enabled = configured(process.env);
  if (req.method === 'GET' && !req.query.id) { res.status(200).json({ enabled, sponsorAddress, configuration: configurationStatus(process.env) }); return; }
  if (!enabled) { res.status(503).json({ error: 'Sponsor unavailable' }); return; }
  try {
    const sponsor = createSponsor(process.env);
    if (req.method === 'GET' && typeof req.query.id === 'string') {
      res.status(200).json(await sponsor.status(req.query.id)); return;
    }
    // Origin is defence in depth; authorization is the beneficiary's scoped,
    // expiring EIP-712 signature, never an address passed from the browser.
    if (req.method !== 'POST' || req.headers.origin !== process.env.SPONSOR_APP_ORIGIN?.trim()) {
      res.status(403).json({ error: 'Sponsor invalid request' }); return;
    }
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as Record<string, unknown>;
    if (!body || JSON.stringify(body).length > 12000) throw new Error('invalid');
    if (body.action === 'challenge' && typeof body.beneficiary === 'string' && typeof body.allocationId === 'string') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0];
      res.status(200).json(await sponsor.challenge(body.beneficiary, body.allocationId, ip)); return;
    }
    if (body.action === 'claim' && typeof body.id === 'string' && typeof body.signature === 'string') {
      res.status(200).json(await sponsor.claim(body.id, body.signature as `0x${string}`)); return;
    }
    res.status(400).json({ error: 'Sponsor invalid request' });
  } catch {
    // viem/provider exceptions can contain request details. Never return/log them.
    res.status(503).json({ error: 'Sponsor request unavailable; retry later' });
  }
}
