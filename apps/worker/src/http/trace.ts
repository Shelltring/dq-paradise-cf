import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './errors';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveTraceId(requestId: string | null): string {
  return requestId && uuidPattern.test(requestId) ? requestId : crypto.randomUUID();
}

export const traceMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const traceId = resolveTraceId(c.req.header('X-Request-Id') ?? null);
  const startedAt = performance.now();
  c.set('traceId', traceId);
  c.header('X-Trace-Id', traceId);
  c.header('Cache-Control', 'no-store');

  await next();

  console.info(JSON.stringify({
    traceId,
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    status: c.res.status,
    durationMs: Math.round(performance.now() - startedAt),
  }));
};
