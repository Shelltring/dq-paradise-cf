import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResponse, AuthMe, LogoutResult } from '@tuanzi/shared';
import { createAccessAuth } from '../../apps/worker/src/auth/access';
import { createDevAuth } from '../../apps/worker/src/auth/dev';
import type { AuthProvider } from '../../apps/worker/src/auth/provider';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import worker from '../../apps/worker/src/index';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createEnv(
  environment: WorkerEnv['ENVIRONMENT'] = 'local',
  devUserLegacyId = '10001',
): WorkerEnv {
  return {
    DB: {} as D1Database,
    ASSETS: { fetch: async () => new Response('not found') } as unknown as Fetcher,
    ENVIRONMENT: environment,
    DEV_USER_LEGACY_ID: devUserLegacyId,
  };
}

function createExecutionContext(email?: string): ExecutionContext {
  return {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
    exports: {},
    access: email === undefined ? undefined : {
      aud: 'test-audience',
      async getIdentity() {
        return { email };
      },
    },
  } as unknown as ExecutionContext;
}

async function createHarness(options: {
  provider?: 'access' | 'dev';
  environment?: WorkerEnv['ENVIRONMENT'];
  defaultLegacyId?: string;
  accessEmail?: string;
} = {}) {
  const database = await createTestDatabase();
  await seedTwoMemberLedger(database);
  const env = createEnv(options.environment, options.defaultLegacyId);
  const auth = options.provider === 'access'
    ? createAccessAuth(database)
    : createDevAuth(database);
  const app = createApp({ database, auth, env });
  return {
    app,
    database,
    env,
    executionCtx: createExecutionContext(options.accessEmail),
  };
}

type Harness = Awaited<ReturnType<typeof createHarness>>;

function send(
  harness: Harness,
  path: string,
  init: RequestInit = {},
  executionCtx = harness.executionCtx,
) {
  const headers = new Headers(init.headers);
  if (!headers.has('Origin')) headers.set('Origin', 'http://localhost');
  return harness.app.request(
    `http://localhost${path}`,
    { ...init, headers },
    harness.env,
    executionCtx,
  );
}

function postJson(body: unknown, headers?: HeadersInit): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

async function readBody<T>(response: Response): Promise<ApiResponse<T>> {
  return response.json() as Promise<ApiResponse<T>>;
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('HTTP framework and authentication', () => {
  it('generates a UUID trace id and returns it in the body and header', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/me');
    const body = await readBody<AuthMe>(response);

    expect(response.status).toBe(200);
    expect(body.traceId).toMatch(uuidPattern);
    expect(response.headers.get('X-Trace-Id')).toBe(body.traceId);
  });

  it('logs request metadata without cookies or request bodies', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/me', {
      headers: { Cookie: 'session=secret', 'X-Request-Id': '22222222-2222-4222-8222-222222222222' },
    });
    await readBody<AuthMe>(response);

    const log = JSON.parse(String(vi.mocked(console.info).mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(log).toMatchObject({
      traceId: '22222222-2222-4222-8222-222222222222',
      method: 'GET',
      path: '/api/auth/me',
      status: 200,
    });
    expect(log.durationMs).toEqual(expect.any(Number));
    expect(log).not.toHaveProperty('cookie');
    expect(log).not.toHaveProperty('body');
  });

  it('logs rejected requests with their error status', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/me', { method: 'PUT' });
    await readBody<never>(response);

    const log = JSON.parse(String(vi.mocked(console.info).mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(log.status).toBe(405);
    expect(log.traceId).toEqual(expect.any(String));
  });

  it('logs a safe error code for unexpected failures', async () => {
    const database = await createTestDatabase();
    const env = createEnv();
    const failure = Object.assign(new Error('password=secret'), { code: 'DB_UNAVAILABLE' });
    const auth: AuthProvider = {
      async authenticate() {
        throw failure;
      },
      getLogoutUrl() {
        return '/';
      },
    };
    const app = createApp({ database, auth, env });
    const response = await app.request(
      'http://localhost/api/auth/me',
      { headers: { Origin: 'http://localhost' } },
      env,
      createExecutionContext(),
    );
    await readBody<never>(response);

    const log = JSON.parse(String(vi.mocked(console.error).mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(log).toMatchObject({ event: 'unhandled_error', errorName: 'Error', errorCode: 'DB_UNAVAILABLE' });
    expect(JSON.stringify(log)).not.toContain('secret');
  });

  it('preserves a valid request id and replaces an invalid one', async () => {
    const harness = await createHarness();
    const validId = '11111111-1111-4111-8111-111111111111';
    const validResponse = await send(harness, '/api/auth/me', {
      headers: { 'X-Request-Id': validId },
    });
    const invalidResponse = await send(harness, '/api/auth/me', {
      headers: { 'X-Request-Id': 'not-a-uuid' },
    });
    const validBody = await readBody<AuthMe>(validResponse);
    const invalidBody = await readBody<AuthMe>(invalidResponse);

    expect(validBody.traceId).toBe(validId);
    expect(invalidBody.traceId).not.toBe('not-a-uuid');
    expect(invalidBody.traceId).toMatch(uuidPattern);
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('rejects %s with 405', async (method) => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/me', { method });
    const body = await readBody<never>(response);

    expect(response.status).toBe(405);
    expect(body.error?.code).toBe('METHOD_NOT_ALLOWED');
    expect(response.headers.get('Allow')).toBe('GET, POST');
  });

  it('returns 401 without a trusted Access identity and ignores email headers', async () => {
    const harness = await createHarness({ provider: 'access' });
    const response = await send(harness, '/api/auth/me', {
      headers: { 'Cf-Access-Authenticated-User-Email': 'one@example.test' },
    });
    const body = await readBody<never>(response);

    expect(response.status).toBe(401);
    expect(body.error?.code).toBe('UNAUTHORIZED');
    expect(response.headers.get('X-Trace-Id')).toBe(body.traceId);
  });

  it('returns 403 for an unmapped Access identity', async () => {
    const harness = await createHarness({ provider: 'access', accessEmail: 'unknown@example.test' });
    const response = await send(harness, '/api/auth/me');
    const body = await readBody<never>(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  it('returns 403 for a disabled mapped user', async () => {
    const harness = await createHarness({ provider: 'access', accessEmail: 'one@example.test' });
    await harness.database.run('UPDATE users SET disabled = 1 WHERE legacy_id = ?', ['10001']);
    const response = await send(harness, '/api/auth/me');
    const body = await readBody<never>(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  it('rejects development authentication in production', async () => {
    const harness = await createHarness({ environment: 'production' });
    const response = await send(harness, '/api/auth/me', {
      headers: { 'X-Dev-User-Legacy-Id': '10001' },
    });
    const body = await readBody<never>(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  it('returns 403 when the local development user is not configured', async () => {
    const harness = await createHarness();
    Reflect.deleteProperty(harness.env, 'DEV_USER_LEGACY_ID');
    const response = await send(harness, '/api/auth/me');
    const body = await readBody<never>(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  it('rejects cross-origin POST requests', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/logout', postJson({}, {
      Origin: 'https://evil.example',
    }));
    const body = await readBody<never>(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  it('requires JSON content type on POST', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/logout', {
      method: 'POST',
      body: '{}',
    });
    const body = await readBody<never>(response);

    expect(response.status).toBe(415);
    expect(body.error?.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects JSON bodies larger than 32KB', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 'x'.repeat(32769) }),
    });
    const body = await readBody<never>(response);

    expect(response.status).toBe(413);
    expect(body.error?.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('cancels oversized streamed bodies without buffering the whole stream', async () => {
    const harness = await createHarness();
    let pulledChunks = 0;
    let cancelled = false;
    const chunk = new Uint8Array(32 * 1024 + 1).fill(120);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulledChunks += 1;
        if (pulledChunks > 10) controller.close();
        else controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = await send(harness, '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit);
    const responseBody = await readBody<never>(response);

    expect(response.status).toBe(413);
    expect(responseBody.error?.code).toBe('PAYLOAD_TOO_LARGE');
    expect(cancelled).toBe(true);
    expect(pulledChunks).toBeLessThan(10);
  });

  it('maps invalid JSON to a validation error', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });
    const body = await readBody<never>(response);

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['one@example.test', '测试用户 A'],
    ['two@example.test', '测试用户 B'],
  ])('maps %s to the same shared ledger', async (email, nickname) => {
    const harness = await createHarness({ provider: 'access', accessEmail: email });
    const response = await send(harness, '/api/auth/me');
    const body = await readBody<AuthMe>(response);

    expect(response.status).toBe(200);
    expect(body.data).toEqual({
      user: { id: expect.any(String), nickname, legacyId: email.startsWith('one') ? '10001' : '10002' },
      ledgerIds: [ledgerId],
    });
  });

  it('returns a unified 404 response for unknown API routes', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/not-found');
    const body = await readBody<never>(response);

    expect(response.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
    expect(response.headers.get('X-Trace-Id')).toBe(body.traceId);
  });

  it('uses Access authentication for production API requests', async () => {
    const env = createEnv('production');
    const response = await worker.fetch(
      new Request('http://localhost/api/auth/me'),
      env,
      createExecutionContext() as never,
    );
    const body = await readBody<never>(response);

    expect(response.status).toBe(401);
    expect(body.error?.code).toBe('UNAUTHORIZED');
  });

  it('falls back to static assets for non-API requests', async () => {
    const env = createEnv();
    const response = await worker.fetch(
      new Request('http://localhost/'),
      env,
      createExecutionContext() as never,
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe('not found');
  });

  it('returns the provider-specific logout URL', async () => {
    const devHarness = await createHarness();
    const accessHarness = await createHarness({ provider: 'access', accessEmail: 'one@example.test' });
    const devResponse = await send(devHarness, '/api/auth/logout', postJson({}));
    const accessResponse = await send(accessHarness, '/api/auth/logout', postJson({}));

    await expect(readBody<LogoutResult>(devResponse)).resolves.toMatchObject({
      data: { logoutUrl: '/' },
    });
    await expect(readBody<LogoutResult>(accessResponse)).resolves.toMatchObject({
      data: { logoutUrl: '/cdn-cgi/access/logout' },
    });
  });
});
