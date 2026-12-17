import { isIP } from 'node:net';
import { createIntake, intakeConfig } from './intake.mjs';

// Vercel overwrites X-Forwarded-For on its ingress. Do not trust arbitrary
// forwarded IP headers on the standalone local server.
function clientIp(request) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return isIP(ip) ? ip : 'unknown';
}

export function createVercelHandlers(env = process.env, overrides = {}) {
  const config = intakeConfig(env);
  const intake = createIntake({ ...config, ...overrides,
    // The operator must install a shared WAF rate limit before enabling intake.
    // This flag is an explicit acknowledgement, not automatic WAF verification.
    enabled: config.enabled && env.VERCEL_ENV === 'production' && env.INTAKE_RATE_LIMIT_READY === 'true',
    enforceRequestOrigin: true,
  });
  return {
    status: request => intake.status(request),
    requests: request => intake.submit(request, clientIp(request)),
  };
}

export const vercelHandlers = createVercelHandlers();
