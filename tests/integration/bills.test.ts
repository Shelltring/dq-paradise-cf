import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiResponse,
  Bill,
  BillListQuery,
  BillListResult,
  CreateBillInput,
  Database,
  Principal,
  SqlValue,
} from '@tuanzi/shared';
import { isIsoDate, parseAmountToCents, todayInShanghai } from '@tuanzi/shared';
import { createDevAuth } from '../../apps/worker/src/auth/dev';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import { CategoryService } from '../../apps/worker/src/services/categories';
import { BillService } from '../../apps/worker/src/services/bills';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const userAId = '00000000-0000-4000-8000-000000000010';
const userBId = '00000000-0000-4000-8000-000000000011';
const expenseOtherId = '00000000-0000-4000-8000-000000000002';
const incomeOtherId = '00000000-0000-4000-8000-000000000003';
const timestamp = '2026-11-26T00:00:00.000Z';

function billInput(overrides: Partial<CreateBillInput> = {}): CreateBillInput {
  return {
    kind: 'expense',
    categoryId: expenseOtherId,
    amount: '12.34',
    occurredOn: '2026-01-15',
    ...overrides,
  };
}

function principal(userId: string): Principal {
  return { userId, identityId: `test:${userId}`, ledgerIds: [ledgerId] };
}

async function createServiceHarness() {
  const database = await createTestDatabase();
  await seedTwoMemberLedger(database);
  return {
    database,
    principalA: principal(userAId),
    principalB: principal(userBId),
    service: new BillService(database),
    categories: new CategoryService(database),
  };
}

async function insertLegacyBill(database: Database) {
  await database.run(
    `INSERT INTO bills (id, legacy_id, ledger_id, creator_id, kind, category_id,
                        amount_cents, occurred_on, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'expense', ?, 100, '2026-01-01', 'migration', ?, ?)`,
    [
      '00000000-0000-4000-8000-000000000201',
      '1234567890123456789',
      ledgerId,
      userAId,
      expenseOtherId,
      timestamp,
      timestamp,
    ],
  );
}

async function readBody<T>(response: Response): Promise<ApiResponse<T>> {
  return response.json() as Promise<ApiResponse<T>>;
}

function createHttpHarness() {
  return createServiceHarness().then(({ database }) => {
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
  });
}

type HttpHarness = Awaited<ReturnType<typeof createHttpHarness>>;

function send(harness: HttpHarness, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has('Origin')) headers.set('Origin', 'http://localhost');
  return harness.app.request(
    `http://localhost${path}`,
    { ...init, headers },
    harness.env,
    harness.executionCtx,
  );
}

function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('bill amount and date validation', () => {
  it.each([
    ['0.01', 1],
    ['12.34', 1234],
    ['999999999.99', 99999999999],
  ])('converts %s to integer cents without floating point arithmetic', (amount, expected) => {
    expect(parseAmountToCents(amount)).toBe(expected);
  });

  it.each(['0', '-1', '1.234', '1e3', '.5', '', '1000000000']) (
    'rejects invalid amount %s',
    (amount) => {
      expect(() => parseAmountToCents(amount)).toThrow();
    },
  );

  it.each(['2024-02-29', '2026-01-01', '2026-12-31'])('accepts real Gregorian date %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(['2023-02-29', '2026-02-30', '2026-13-01', '2026-1-01', '2026-01-32']) (
    'rejects invalid date %s',
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );

  it('returns today in Shanghai as an ISO date', () => {
    expect(todayInShanghai()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isIsoDate(todayInShanghai())).toBe(true);
  });
});

describe('BillService', () => {
  it('creates a manual bill with integer cents and the principal as creator', async () => {
    const { database, principalA, service } = await createServiceHarness();
    const created = await service.create(principalA, billInput({ note: '   ', payChannel: '  ' }));

    expect(created).toMatchObject({
      kind: 'expense',
      categoryId: expenseOtherId,
      amountCents: 1234,
      occurredOn: '2026-01-15',
      note: null,
      payChannel: null,
      creator: { id: userAId, legacyId: '10001' },
    });
    await expect(database.get<{ creator_id: string; source: string }>(
      'SELECT creator_id, source FROM bills WHERE id = ?',
      [created.id],
    )).resolves.toEqual({ creator_id: userAId, source: 'manual' });
  });

  it.each(['0', '-1', '1.234', '1e3', '.5'])('rejects invalid bill amount %s', async (amount) => {
    const { principalA, service } = await createServiceHarness();
    await expect(service.create(principalA, billInput({ amount })))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it.each([
    { occurredOn: '2023-02-29' },
    { occurredOn: '2026-13-01' },
    { note: 'x'.repeat(256) },
    { payChannel: 'x'.repeat(11) },
  ])('rejects invalid bill fields %#', async (overrides) => {
    const { principalA, service } = await createServiceHarness();
    await expect(service.create(principalA, billInput(overrides)))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('requires explicit confirmation for a future bill date', async () => {
    const { principalA, service } = await createServiceHarness();
    const future = billInput({ occurredOn: '2999-01-01' });

    await expect(service.create(principalA, future))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(service.create(principalA, { ...future, confirmFuture: true }))
      .resolves.toMatchObject({ occurredOn: '2999-01-01' });
  });

  it('rejects an inactive category', async () => {
    const { principalA, service, categories } = await createServiceHarness();
    const category = await categories.create(principalA, {
      kind: 'expense',
      name: '停用类型',
      colorKey: 'sage',
      iconKey: 'more',
    });
    await categories.setActive(principalA, category.id, false);

    await expect(service.create(principalA, billInput({ categoryId: category.id })))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rejects a category whose direction differs from the bill', async () => {
    const { principalA, service } = await createServiceHarness();
    await expect(service.create(principalA, billInput({ categoryId: incomeOtherId })))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('updates an existing bill and preserves its creator', async () => {
    const { principalA, service, categories } = await createServiceHarness();
    const created = await service.create(principalA, billInput());
    const category = await categories.create(principalA, {
      kind: 'expense',
      name: '交通',
      colorKey: 'teal',
      iconKey: 'transport',
    });

    const updated = await service.update(principalA, {
      ...billInput({
        categoryId: category.id,
        amount: '20.50',
        occurredOn: '2026-01-16',
        note: '更新备注',
      }),
      id: created.id,
    });

    expect(updated).toMatchObject({
      id: created.id,
      categoryId: category.id,
      amountCents: 2050,
      occurredOn: '2026-01-16',
      note: '更新备注',
      creator: { id: userAId },
    });
  });

  it('rejects updating a bill with a category that became inactive', async () => {
    const { principalA, service, categories } = await createServiceHarness();
    const category = await categories.create(principalA, {
      kind: 'expense',
      name: '临时类型',
      colorKey: 'amber',
      iconKey: 'coffee',
    });
    const created = await service.create(principalA, billInput({ categoryId: category.id }));
    await categories.setActive(principalA, category.id, false);

    await expect(service.update(principalA, { ...billInput({ categoryId: category.id }), id: created.id }))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('returns not found when updating a missing bill', async () => {
    const { principalA, service } = await createServiceHarness();
    await expect(service.update(principalA, {
      ...billInput(),
      id: '00000000-0000-4000-8000-000000000299',
    })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('filters by month, direction, category and creator with pagination', async () => {
    const { principalA, principalB, service } = await createServiceHarness();
    await service.create(principalA, billInput({ amount: '1.00', occurredOn: '2026-01-10' }));
    await service.create(principalB, billInput({ amount: '2.00', occurredOn: '2026-01-09' }));
    await service.create(principalA, billInput({ amount: '3.00', occurredOn: '2026-01-08' }));
    await service.create(principalA, billInput({
      kind: 'income',
      categoryId: incomeOtherId,
      amount: '4.00',
      occurredOn: '2026-01-07',
    }));
    await service.create(principalA, billInput({ amount: '5.00', occurredOn: '2026-02-01' }));

    const filtered = await service.list(principalA, {
      month: '2026-01',
      kind: 'expense',
      categoryId: expenseOtherId,
      creatorId: userAId,
    });
    expect(filtered.items.map((bill) => bill.occurredOn)).toEqual(['2026-01-10', '2026-01-08']);
    expect(filtered.total).toBe(2);
    expect(filtered.summary).toEqual({ totalCount: 2, incomeCents: 0, expenseCents: 400 });

    const paged = await service.list(principalA, {
      month: '2026-01',
      kind: 'expense',
      page: 2,
      pageSize: 1,
    });
    expect(paged).toMatchObject({ total: 3, page: 2, pageSize: 1 });
    expect(paged.items).toHaveLength(1);
    expect(paged.items[0]?.occurredOn).toBe('2026-01-09');
  });

  it('filters by a fuzzy note and treats wildcard characters literally', async () => {
    const { principalA, service } = await createServiceHarness();
    await service.create(principalA, billInput({ amount: '1.00', occurredOn: '2026-01-10', note: '咖啡' }));
    await service.create(principalA, billInput({ amount: '2.00', occurredOn: '2026-01-09', note: '咖啡和蛋糕' }));
    await service.create(principalA, billInput({ amount: '3.00', occurredOn: '2026-01-08', note: '打车' }));
    await service.create(principalA, billInput({ amount: '4.00', occurredOn: '2026-01-07', note: '100%返现' }));

    const coffee = await service.list(principalA, { note: '咖啡' });
    expect(coffee.items.map((bill) => bill.note)).toEqual(['咖啡', '咖啡和蛋糕']);
    expect(coffee.summary.totalCount).toBe(2);

    const percent = await service.list(principalA, { note: '%' });
    expect(percent.items.map((bill) => bill.note)).toEqual(['100%返现']);
  });

  it('filters by an inclusive date range and rejects reversed ranges', async () => {
    const { principalA, service } = await createServiceHarness();
    await service.create(principalA, billInput({ amount: '1.00', occurredOn: '2026-01-05' }));
    await service.create(principalA, billInput({ amount: '2.00', occurredOn: '2026-01-20' }));
    await service.create(principalA, billInput({ amount: '3.00', occurredOn: '2026-02-01' }));

    const filtered = await service.list(principalA, {
      startDate: '2026-01-01',
      endDate: '2026-01-15',
      kind: 'expense',
    });
    expect(filtered.items.map((bill) => bill.occurredOn)).toEqual(['2026-01-05']);

    await expect(service.list(principalA, {
      startDate: '2026-02-01',
      endDate: '2026-01-01',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('rejects page values whose offset exceeds the safe integer range', async () => {
    const { principalA, service } = await createServiceHarness();
    await expect(service.list(principalA, { page: Number.MAX_SAFE_INTEGER, pageSize: 100 }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('includes bills in December 9999', async () => {
    const { principalA, service } = await createServiceHarness();
    await service.create(principalA, billInput({ occurredOn: '9999-12-31', confirmFuture: true }));

    const result = await service.list(principalA, { month: '9999-12' });
    expect(result.total).toBe(1);
    expect(result.items[0]?.occurredOn).toBe('9999-12-31');
  });

  it('maps a bill deleted between update and read-back to not found', async () => {
    const { database, principalA, service } = await createServiceHarness();
    const created = await service.create(principalA, billInput());
    let deleteBeforeRead = false;
    const racingDatabase: Database = {
      async run(sql, params) {
        const result = await database.run(sql, params);
        if (sql.startsWith('UPDATE bills SET')) deleteBeforeRead = true;
        return result;
      },
      async get<T>(sql: string, params?: SqlValue[]) {
        if (deleteBeforeRead && sql.includes('JOIN users')) {
          deleteBeforeRead = false;
          await database.run('DELETE FROM bills WHERE id = ?', [created.id]);
          return null;
        }
        return database.get<T>(sql, params);
      },
      all: database.all.bind(database),
      batch: database.batch.bind(database),
    };
    const racingService = new BillService(racingDatabase);

    await expect(racingService.update(principalA, { ...billInput({ amount: '20.00' }), id: created.id }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns a 19-digit legacy id as text', async () => {
    const { database, principalA, service } = await createServiceHarness();
    await insertLegacyBill(database);

    const result = await service.list(principalA);
    const bill = result.items.find((item) => item.legacyId === '1234567890123456789');
    expect(bill?.legacyId).toBe('1234567890123456789');
    expect(typeof bill?.legacyId).toBe('string');
  });

  it('physically deletes a bill and reports a second delete as not found', async () => {
    const { database, principalA, service } = await createServiceHarness();
    const created = await service.create(principalA, billInput());

    await expect(service.remove(principalA, created.id)).resolves.toBeUndefined();
    await expect(database.get('SELECT id FROM bills WHERE id = ?', [created.id])).resolves.toBeNull();
    await expect(service.remove(principalA, created.id))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('Bill HTTP routes', () => {
  it('supports list, create, update and delete action endpoints', async () => {
    const harness = await createHttpHarness();
    const createResponse = await send(harness, '/api/bills/create', postJson(billInput({ note: '午饭' })));
    const created = await readBody<Bill>(createResponse);
    expect(createResponse.status).toBe(201);
    const id = created.data?.id ?? '';

    const listResponse = await send(harness, '/api/bills?month=2026-01&kind=expense&page=1&page_size=1');
    await expect(readBody<BillListResult>(listResponse)).resolves.toMatchObject({
      data: { total: 1, page: 1, pageSize: 1 },
    });

    const noteResponse = await send(harness, `/api/bills?note=${encodeURIComponent('午饭')}`);
    await expect(readBody<BillListResult>(noteResponse)).resolves.toMatchObject({
      data: { total: 1 },
    });

    const updateResponse = await send(harness, '/api/bills/update', postJson({
      ...billInput({ amount: '9.99' }),
      id,
    }));
    await expect(readBody<Bill>(updateResponse)).resolves.toMatchObject({
      data: { id, amountCents: 999 },
    });

    const deleteResponse = await send(harness, '/api/bills/delete', postJson({ id }));
    await expect(readBody<{ deleted: true }>(deleteResponse)).resolves.toMatchObject({
      data: { deleted: true },
    });
  });

  it('maps invalid amount input to a validation error', async () => {
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/bills/create', postJson(billInput({ amount: '1e3' })));

    expect(response.status).toBe(400);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('rejects an unsafe page offset at the HTTP boundary', async () => {
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/bills?page=9007199254740991&page_size=100');

    expect(response.status).toBe(400);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('maps deletion of a missing bill to not found', async () => {
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/bills/delete', postJson({
      id: '00000000-0000-4000-8000-000000000299',
    }));

    expect(response.status).toBe(404);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });
});
