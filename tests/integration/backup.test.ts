import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { describe, expect, it } from 'vitest';
import type { ApiResponse, BackupPayload, Principal } from '@tuanzi/shared';
import { createDevAuth } from '../../apps/worker/src/auth/dev';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import { BackupService } from '../../apps/worker/src/services/backup';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const userAId = '00000000-0000-4000-8000-000000000010';
const userBId = '00000000-0000-4000-8000-000000000011';
const expenseOtherId = '00000000-0000-4000-8000-000000000002';
const timestamp = '2026-11-26T00:00:00.000Z';
const principal: Principal = {
  userId: userAId,
  identityId: 'test:user-a',
  ledgerIds: [ledgerId],
};

async function createHarness() {
  const database = await createTestDatabase();
  const { userBId } = await seedTwoMemberLedger(database);
  await database.run(
    `INSERT INTO bills (
       id, legacy_id, ledger_id, creator_id, kind, category_id, amount_cents,
       occurred_on, note, pay_channel, source, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'expense', ?, 1234, '2026-11-20', '午餐', '微信', 'manual', ?, ?)`,
    ['00000000-0000-4000-8000-000000000101', '90001', ledgerId, userBId, expenseOtherId, timestamp, timestamp],
  );
  const env: WorkerEnv = {
    DB: {} as D1Database,
    ASSETS: { fetch: async () => new Response('not found') } as unknown as Fetcher,
    ENVIRONMENT: 'local',
    DEV_USER_LEGACY_ID: '10001',
  };
  const executionCtx = {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
  } as ExecutionContext;
  const app = createApp({ database, auth: createDevAuth(database), env });
  return { database, app, env, executionCtx };
}

type Harness = Awaited<ReturnType<typeof createHarness>>;

function send(harness: Harness, path: string) {
  return harness.app.request(
    `http://localhost${path}`,
    { headers: { Origin: 'http://localhost' } },
    harness.env,
    harness.executionCtx,
  );
}

describe('backup export', () => {
  it('exports only the current ledger with raw bill fields and no runtime billCount', async () => {
    const { database } = await createHarness();
    const payload = await new BackupService(database).export(principal);

    expect(payload.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(payload.exportedAt))).toBe(false);
    expect(payload.ledger).toMatchObject({ id: ledgerId, name: '团子记账' });
    expect(payload.members).toHaveLength(2);
    expect(payload.members.map((member) => member.role)).toEqual(['member', 'member']);
    expect(payload.categories).toHaveLength(2);
    expect(payload.categories.some((category) => category.is_system === 1)).toBe(true);
    expect(payload.categories.every((category) => !('billCount' in category))).toBe(true);
    expect(payload.bills).toEqual([
      expect.objectContaining({
        legacy_id: '90001',
        amount_cents: 1234,
        occurred_on: '2026-11-20',
        creator_id: userBId,
      }),
    ]);
    expect(payload.identities).toEqual(expect.arrayContaining([
      { provider: 'cloudflare-access', subject: 'one@example.test', user_id: userAId },
    ]));
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(/password|salt|accessToken|session|cookie/i);
  });

  it('serves the backup through the unified API envelope', async () => {
    const harness = await createHarness();
    const response = await send(harness, '/api/backup');
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Trace-Id')).toBeTruthy();
    const body = await response.json() as ApiResponse<BackupPayload>;
    expect(body.error).toBeNull();
    expect(body.data?.schemaVersion).toBe(1);
    expect(body.data?.bills).toHaveLength(1);
    expect(body.traceId).toBe(response.headers.get('X-Trace-Id'));
  });
});
