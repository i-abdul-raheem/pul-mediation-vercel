import { randomUUID } from 'node:crypto';
import { validateRequest } from './validation.mjs';

export const securityHeaders = Object.freeze({
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Frame-Options': 'DENY',
});
const MAX_BYTES = 16_384;
const json = (status, data, headers = {}) => Response.json(data, {
  status, headers: { ...securityHeaders, 'Cache-Control': 'no-store', ...headers },
});

function isHttpsUrl(value, originOnly = false) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash &&
      (!originOnly || value === url.origin);
  } catch { return false; }
}

// Supplemental protection only: buckets are not shared across instances.
export function createRateLimiter({ max = 8, windowMs = 600_000, now = Date.now } = {}) {
  const buckets = new Map();
  return ip => {
    const time = now();
    for (const [key, bucket] of buckets) if (bucket.until <= time) buckets.delete(key);
    let bucket = buckets.get(ip);
    if (!bucket) {
      if (buckets.size >= 10_000) return false;
      bucket = { count: 0, until: time + windowMs };
      buckets.set(ip, bucket);
    }
    return ++bucket.count <= max;
  };
}

async function readJson(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) return { error: 'size' };
  if (!request.body) return { error: 'invalid-json' };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) return { error: 'size' };
      chunks.push(value);
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    return { data: JSON.parse(text) };
  } catch { return { error: 'invalid-json' }; }
  finally { reader.releaseLock(); }
}

export function createIntake({
  origin = '', webhook = '', token = '', enabled = false,
  enforceRequestOrigin = false, limit = createRateLimiter(),
  deliver = async data => {
    const result = await fetch(webhook, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    // Do not retain or log the destination response body.
    if (result.body) await result.body.cancel().catch(() => {});
    if (!result.ok) throw new Error('Delivery failed');
  },
} = {}) {
  const configured = enabled && isHttpsUrl(origin, true) && isHttpsUrl(webhook) && Boolean(token.trim());
  const available = request => Boolean(configured && (!enforceRequestOrigin || new URL(request.url).origin === origin));

  return {
    status(request) {
      if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
      return json(200, { intakeEnabled: available(request) });
    },
    async submit(request, ip = 'unknown') {
      if (request.method !== 'POST') return json(405, { error: 'method' }, { Allow: 'POST' });
      if (!available(request)) return json(503, { error: 'disabled' });
      if (request.headers.get('origin') !== origin) return json(403, { error: 'origin' });
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json(415, { error: 'content-type' });
      if (!limit(ip)) return json(429, { error: 'rate-limit' }, { 'Retry-After': '600' });
      const raw = await readJson(request);
      if (raw.error) return json(raw.error === 'size' ? 413 : 400, { error: raw.error });
      const parsed = validateRequest(raw.data);
      if (!parsed.ok) return json(400, { fields: parsed.fields });
      const requestId = randomUUID();
      try { await deliver({ requestId, receivedAt: new Date().toISOString(), ...parsed.data }); }
      catch { return json(502, { error: 'delivery' }); }
      return json(201, { requestId });
    },
  };
}

export function intakeConfig(env = process.env) {
  return {
    origin: env.PUBLIC_ORIGIN || '',
    webhook: env.INTAKE_WEBHOOK_URL || '',
    token: env.INTAKE_WEBHOOK_TOKEN || '',
    enabled: env.INTAKE_ENABLED === 'true',
  };
}
