import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiResponse, AuthMe } from '@tuanzi/shared';
import { createPasswordAuth } from '../../apps/worker/src/auth/password';
import { PasswordAuthService } from '../../apps/worker/src/services/password-auth';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

function createEnv(): WorkerEnv {
  return {
    DB: {} as D1Database,
    ASSETS: { fetch: async () => new Response('not found') } as unknown as Fetcher,
    ENVIRONMENT: 'local',
    DEV_USER_LEGACY_ID: '',
    AUTH_MODE: 'password',
    SESSION_SECRET: 'test-session-secret-at-least-32-characters',
    AUTH_USER_1_EMAIL: 'one@example.test',
    AUTH_USER_1_PASSWORD: 'correct-password-one',
    AUTH_USER_2_EMAIL: 'two@example.test',
    AUTH_USER_2_PASSWORD: 'correct-password-two',
  };
}

async function createHarness() {
  const database = await createTestDatabase();
  await seedTwoMemberLedger(database);
  const env = createEnv();
  const app = createApp({
    database,
    env,
    auth: createPasswordAuth(database, env),
    passwordAuth: new PasswordAuthService(database, env),
  });
  const executionCtx = {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
  } as ExecutionContext;
  return { database, app, env, executionCtx };
}

type Harness = Awaited<ReturnType<typeof createHarness>>;

function login(harness: Harness, email: string, password: string, ip = '203.0.113.10') {
  return harness.app.request('http://localhost/api/auth/login', {
    method: 'POST',
    headers: {
      Origin: 'http://localhost',
      'Content-Type': 'application/json',
      'CF-Connecting-IP': ip,
    },
    body: JSON.stringify({ email, password }),
  }, harness.env, harness.executionCtx);
}

describe('password authentication', () => {
  let harness: Harness;
  beforeEach(async () => { harness = await createHarness(); });

  it('logs in with email/password and authenticates the signed session cookie', async () => {
    const response = await login(harness, 'one@example.test', 'correct-password-one');
    expect(response.status).toBe(200);
    const body = await response.json() as ApiResponse<AuthMe>;
    expect(body.data?.user.nickname).toBe('测试用户 A');
    const cookie = response.headers.get('Set-Cookie');
    expect(cookie).toContain('tuanzi_session=');
    expect(cookie).toContain('HttpOnly');

    const me = await harness.app.request('http://localhost/api/auth/me', {
      headers: { Cookie: cookie?.split(';', 1)[0] ?? '' },
    }, harness.env, harness.executionCtx);
    expect(me.status).toBe(200);
    expect((await me.json() as ApiResponse<AuthMe>).data?.user.nickname).toBe('测试用户 A');
  });

  it('rejects wrong credentials without revealing which field was wrong', async () => {
    const response = await login(harness, 'one@example.test', 'wrong');
    expect(response.status).toBe(401);
    const body = await response.json() as ApiResponse<never>;
    expect(body.error?.message).toBe('邮箱或密码不正确');
  });

  it('rate limits repeated failures per client IP', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await login(harness, 'one@example.test', 'wrong', '198.51.100.9')).status).toBe(401);
    }
    expect((await login(harness, 'one@example.test', 'correct-password-one', '198.51.100.9')).status).toBe(429);
  });

  it('rejects a tampered session cookie', async () => {
    const response = await login(harness, 'two@example.test', 'correct-password-two');
    const cookie = response.headers.get('Set-Cookie')?.split(';', 1)[0] ?? '';
    const me = await harness.app.request('http://localhost/api/auth/me', {
      headers: { Cookie: `${cookie}broken` },
    }, harness.env, harness.executionCtx);
    expect(me.status).toBe(401);
  });

  it('clears the session cookie on logout', async () => {
    const response = await harness.app.request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
      body: '{}',
    }, harness.env, harness.executionCtx);
    expect(response.status).toBe(200);
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });
});
