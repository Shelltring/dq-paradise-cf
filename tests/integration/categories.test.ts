import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiResponse,
  Category,
  CategoryInput,
  Database,
  Principal,
  SqlStatement,
  SqlValue,
} from '@tuanzi/shared';
import { createDevAuth } from '../../apps/worker/src/auth/dev';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import { CategoryService } from '../../apps/worker/src/services/categories';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const userAId = '00000000-0000-4000-8000-000000000010';
const expenseOtherId = '00000000-0000-4000-8000-000000000002';
const incomeOtherId = '00000000-0000-4000-8000-000000000003';
const timestamp = '2026-11-26T00:00:00.000Z';

function categoryInput(overrides: Partial<CategoryInput> = {}): CategoryInput {
  return {
    kind: 'expense',
    name: '餐饮',
    colorKey: 'sage',
    iconKey: 'utensils',
    ...overrides,
  };
}

async function createServiceHarness() {
  const database = await createTestDatabase();
  await seedTwoMemberLedger(database);
  const principal: Principal = {
    userId: userAId,
    identityId: 'test:user-a',
    ledgerIds: [ledgerId],
  };
  return { database, principal, service: new CategoryService(database) };
}

async function insertBill(
  database: Database,
  categoryId: string,
  id = '00000000-0000-4000-8000-000000000101',
  kind = 'expense',
) {
  await database.run(
    `INSERT INTO bills (id, ledger_id, creator_id, kind, category_id, amount_cents, occurred_on, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 100, '2026-11-26', 'manual', ?, ?)`,
    [id, ledgerId, userAId, kind, categoryId, timestamp, timestamp],
  );
}

async function readBody<T>(response: Response): Promise<ApiResponse<T>> {
  return response.json() as Promise<ApiResponse<T>>;
}

function createHttpHarness() {
  return createServiceHarness().then(({ database, service }) => {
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
    return { database, service, app, env, executionCtx };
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
});

describe('CategoryService', () => {
  it('normalizes names and rejects same-direction duplicates', async () => {
    const { service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput({ name: ' 餐饮   外卖 ' }));

    expect(created).toMatchObject({
      name: '餐饮 外卖',
      kind: 'expense',
      colorKey: 'sage',
      iconKey: 'utensils',
      sortOrder: 0,
      isActive: true,
      isSystem: false,
      billCount: 0,
    });
    await expect(service.create(principal, categoryInput({ name: '餐饮 外卖' })))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('maps concurrent duplicate creates to a conflict', async () => {
    const { service, principal } = await createServiceHarness();
    const results = await Promise.allSettled([
      service.create(principal, categoryInput({ name: '并发类型' })),
      service.create(principal, categoryInput({ name: '并发类型' })),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') expect(rejected.reason).toMatchObject({ code: 'CONFLICT' });
    const categories = await service.list(principal, 'expense', true);
    expect(categories.filter((category) => category.name === '并发类型')).toHaveLength(1);
  });

  it.each([
    { name: '   ' },
    { name: 'x'.repeat(33) },
    { colorKey: 'neon' },
    { iconKey: 'unknown' },
    { sortOrder: -1 },
    { sortOrder: 10000 },
  ])('rejects invalid category input %#', async (overrides) => {
    const { service, principal } = await createServiceHarness();
    await expect(service.create(principal, categoryInput(overrides)))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('assigns increasing default sort orders without passing the system category', async () => {
    const { service, principal } = await createServiceHarness();
    const first = await service.create(principal, categoryInput({ name: '交通' }));
    const second = await service.create(principal, categoryInput({ name: '购物' }));

    expect(first.sortOrder).toBe(0);
    expect(second.sortOrder).toBe(1);
  });

  it('rejects changing the category direction during update', async () => {
    const { service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());

    await expect(service.update(principal, created.id, categoryInput({ kind: 'income' })))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('maps concurrent duplicate updates to a conflict', async () => {
    const { service, principal } = await createServiceHarness();
    const first = await service.create(principal, categoryInput({ name: '类型 A' }));
    const second = await service.create(principal, categoryInput({ name: '类型 B' }));
    const input = categoryInput({ name: '并发名称' });
    const results = await Promise.allSettled([
      service.update(principal, first.id, input),
      service.update(principal, second.id, input),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') expect(rejected.reason).toMatchObject({ code: 'CONFLICT' });
    const categories = await service.list(principal, 'expense', true);
    expect(categories.filter((category) => category.name === '并发名称')).toHaveLength(1);
  });

  it('maps a category deleted between update and read-back to not found', async () => {
    const { database, principal, service } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());
    let deleteBeforeRead = false;
    const racingDatabase: Database = {
      async run(sql, params) {
        const result = await database.run(sql, params);
        if (sql.startsWith('UPDATE categories SET name')) deleteBeforeRead = true;
        return result;
      },
      async get<T>(sql: string, params?: SqlValue[]) {
        if (deleteBeforeRead && sql.includes('FROM categories')) {
          deleteBeforeRead = false;
          await database.run('DELETE FROM categories WHERE id = ?', [created.id]);
          return null;
        }
        return database.get<T>(sql, params);
      },
      all: database.all.bind(database),
      batch: database.batch.bind(database),
    };
    const racingService = new CategoryService(racingDatabase);

    await expect(racingService.update(principal, created.id, categoryInput({ name: '更新后删除' })))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('maps a category deleted between deactivation and read-back to not found', async () => {
    const { database, principal, service } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());
    let deleteBeforeRead = false;
    const racingDatabase: Database = {
      async run(sql, params) {
        const result = await database.run(sql, params);
        if (sql.startsWith('UPDATE categories SET is_active')) deleteBeforeRead = true;
        return result;
      },
      async get<T>(sql: string, params?: SqlValue[]) {
        if (deleteBeforeRead && sql.includes('FROM categories')) {
          deleteBeforeRead = false;
          await database.run('DELETE FROM categories WHERE id = ?', [created.id]);
          return null;
        }
        return database.get<T>(sql, params);
      },
      all: database.all.bind(database),
      batch: database.batch.bind(database),
    };
    const racingService = new CategoryService(racingDatabase);

    await expect(racingService.setActive(principal, created.id, false))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('keeps inactive categories queryable but hides them by default', async () => {
    const { service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());
    await service.setActive(principal, created.id, false);

    const defaultList = await service.list(principal, 'expense');
    const allList = await service.list(principal, 'expense', true);
    expect(defaultList.map((category) => category.id)).not.toContain(created.id);
    expect(allList.find((category) => category.id === created.id)?.isActive).toBe(false);
  });

  it('deletes an unused category', async () => {
    const { service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());

    await expect(service.remove(principal, created.id)).resolves.toEqual({ movedBillCount: 0 });
    await expect(service.list(principal, 'expense', true).then(
      (categories) => categories.find((category) => category.id === created.id),
    )).resolves.toBeUndefined();
  });

  it('moves used bills to the same-direction Other category before deletion', async () => {
    const { database, service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());
    await insertBill(database, created.id);
    await insertBill(database, created.id, '00000000-0000-4000-8000-000000000102');

    await expect(service.remove(principal, created.id)).resolves.toEqual({ movedBillCount: 2 });
    const bills = await database.all<{ category_id: string }>('SELECT category_id FROM bills ORDER BY id');
    expect(bills).toEqual([
      { category_id: expenseOtherId },
      { category_id: expenseOtherId },
    ]);
    await expect(database.get('SELECT id FROM categories WHERE id = ?', [created.id])).resolves.toBeNull();
  });

  it('moves used income bills to the income Other category', async () => {
    const { database, service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput({
      kind: 'income',
      name: '奖金',
      iconKey: 'gift',
    }));
    await insertBill(database, created.id, '00000000-0000-4000-8000-000000000103', 'income');

    await expect(service.remove(principal, created.id)).resolves.toEqual({ movedBillCount: 1 });
    await expect(database.get<{ category_id: string }>(
      'SELECT category_id FROM bills WHERE id = ?',
      ['00000000-0000-4000-8000-000000000103'],
    )).resolves.toEqual({ category_id: incomeOtherId });
  });

  it('reports a concurrent second delete as not found instead of a false success', async () => {
    const { database, service, principal } = await createServiceHarness();
    const created = await service.create(principal, categoryInput());
    await insertBill(database, created.id);

    const results = await Promise.allSettled([
      service.remove(principal, created.id),
      service.remove(principal, created.id),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') expect(rejected.reason).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('protects both system Other categories from update, deactivation and deletion', async () => {
    const { service, principal } = await createServiceHarness();

    await expect(service.update(principal, expenseOtherId, categoryInput({ name: '别的' })))
      .rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(service.setActive(principal, expenseOtherId, false))
      .rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(service.remove(principal, expenseOtherId))
      .rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(service.remove(principal, incomeOtherId))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rolls back the bill move when the second delete statement fails', async () => {
    const { database, principal } = await createServiceHarness();
    const service = new CategoryService(database);
    const created = await service.create(principal, categoryInput());
    await insertBill(database, created.id);

    const failingDatabase: Database = {
      run: database.run.bind(database),
      get: database.get.bind(database),
      all: database.all.bind(database),
      async batch(statements: SqlStatement[]) {
        return database.batch(statements.map((statement, index) => (
          index === 1 ? { ...statement, sql: 'DELETE FROM missing_table' } : statement
        )));
      },
    };
    const failingService = new CategoryService(failingDatabase);

    await expect(failingService.remove(principal, created.id)).rejects.toThrow('missing_table');
    await expect(database.get<{ category_id: string }>(
      'SELECT category_id FROM bills WHERE id = ?',
      ['00000000-0000-4000-8000-000000000101'],
    )).resolves.toEqual({ category_id: created.id });
    await expect(database.get('SELECT id FROM categories WHERE id = ?', [created.id]))
      .resolves.toEqual({ id: created.id });
  });
});

describe('Category HTTP routes', () => {
  it('filters category lists by direction and includes inactive types on request', async () => {
    const harness = await createHttpHarness();
    const expense = await harness.service.create(
      { userId: userAId, identityId: 'test:user-a', ledgerIds: [ledgerId] },
      categoryInput({ name: '交通' }),
    );
    await harness.service.create(
      { userId: userAId, identityId: 'test:user-a', ledgerIds: [ledgerId] },
      categoryInput({ kind: 'income', name: '工资', iconKey: 'salary' }),
    );
    await harness.service.setActive(
      { userId: userAId, identityId: 'test:user-a', ledgerIds: [ledgerId] },
      expense.id,
      false,
    );

    const defaultResponse = await send(harness, '/api/categories/list?kind=expense');
    const allResponse = await send(harness, '/api/categories/list?kind=expense&include_inactive=true');
    const defaultBody = await readBody<Category[]>(defaultResponse);
    const allBody = await readBody<Category[]>(allResponse);

    expect(defaultBody.data?.map((category) => category.name)).toEqual(['其他']);
    expect(allBody.data?.map((category) => category.name)).toEqual(['交通', '其他']);
  });

  it('supports create, update, deactivate and delete action endpoints', async () => {
    const harness = await createHttpHarness();
    const createResponse = await send(harness, '/api/categories/create', postJson(categoryInput()));
    const created = await readBody<Category>(createResponse);
    expect(createResponse.status).toBe(201);
    expect(created.data?.id).toEqual(expect.any(String));

    const id = created.data?.id ?? '';
    const updateResponse = await send(harness, '/api/categories/update', postJson({
      ...categoryInput({ name: '餐饮外卖' }),
      id,
    }));
    const inactiveResponse = await send(harness, '/api/categories/set-active', postJson({
      id,
      isActive: false,
    }));
    const deleteResponse = await send(harness, '/api/categories/delete', postJson({ id }));

    await expect(readBody<Category>(updateResponse)).resolves.toMatchObject({
      data: { id, name: '餐饮外卖' },
    });
    await expect(readBody<Category>(inactiveResponse)).resolves.toMatchObject({
      data: { id, isActive: false },
    });
    await expect(readBody<{ movedBillCount: number }>(deleteResponse)).resolves.toMatchObject({
      data: { movedBillCount: 0 },
    });
  });

  it('maps invalid handler input to a validation error', async () => {
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/categories/create', postJson({
      ...categoryInput(),
      name: '',
      colorKey: 'neon',
    }));

    expect(response.status).toBe(400);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});
