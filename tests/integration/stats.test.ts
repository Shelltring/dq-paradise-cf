import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import type { ExecutionContext } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiResponse,
  BillKind,
  CategoryBillDetail,
  CategoryStat,
  DashboardSummary,
  Database,
  ManualCompare,
  MonthCompare,
  PeriodCompare,
  Principal,
  TrendPoint,
} from '@tuanzi/shared';
import { createDevAuth } from '../../apps/worker/src/auth/dev';
import type { WorkerEnv } from '../../apps/worker/src/env';
import { createApp } from '../../apps/worker/src/http/app';
import { DashboardService } from '../../apps/worker/src/services/dashboard';
import { StatsService } from '../../apps/worker/src/services/stats';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const userAId = '00000000-0000-4000-8000-000000000010';
const expenseOtherId = '00000000-0000-4000-8000-000000000002';
const incomeOtherId = '00000000-0000-4000-8000-000000000003';
const foodCategoryId = '00000000-0000-4000-8000-000000000301';
const salaryCategoryId = '00000000-0000-4000-8000-000000000302';
const timestamp = '2026-01-01T00:00:00.000Z';

const principal: Principal = {
  userId: userAId,
  identityId: 'test:user-a',
  ledgerIds: [ledgerId],
};

interface BillFixture {
  kind: BillKind;
  categoryId: string;
  amountCents: number;
  occurredOn: string;
}

async function insertBill(database: Database, bill: BillFixture) {
  await database.run(
    `INSERT INTO bills (id, ledger_id, creator_id, kind, category_id, amount_cents,
                        occurred_on, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`,
    [crypto.randomUUID(), ledgerId, userAId, bill.kind, bill.categoryId, bill.amountCents,
      bill.occurredOn, timestamp, timestamp],
  );
}

async function insertCompareCategories(database: Database) {
  await database.batch([
    {
      sql: `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key,
                                  sort_order, is_active, is_system, created_at, updated_at)
            VALUES (?, ?, 'expense', '餐饮', '餐饮', 'amber', 'utensils', 0, 1, 0, ?, ?)`,
      params: [foodCategoryId, ledgerId, timestamp, timestamp],
    },
    {
      sql: `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key,
                                  sort_order, is_active, is_system, created_at, updated_at)
            VALUES (?, ?, 'income', '工资', '工资', 'sage', 'salary', 0, 1, 0, ?, ?)`,
      params: [salaryCategoryId, ledgerId, timestamp, timestamp],
    },
  ]);
}

async function createStatsHarness(compareFixture = false) {
  const database = await createTestDatabase();
  await seedTwoMemberLedger(database);
  if (compareFixture) await insertCompareCategories(database);
  return { database, service: new StatsService(database), dashboard: new DashboardService(database) };
}

async function seedCompareFixture(database: Database) {
  await insertCompareCategories(database);
  const bills: BillFixture[] = [
    { kind: 'expense', categoryId: foodCategoryId, amountCents: 1500, occurredOn: '2026-01-05' },
    { kind: 'expense', categoryId: expenseOtherId, amountCents: 1500, occurredOn: '2026-01-06' },
    { kind: 'income', categoryId: salaryCategoryId, amountCents: 10000, occurredOn: '2026-01-07' },
    { kind: 'expense', categoryId: foodCategoryId, amountCents: 500, occurredOn: '2026-02-05' },
    { kind: 'expense', categoryId: expenseOtherId, amountCents: 2000, occurredOn: '2026-02-06' },
    { kind: 'income', categoryId: salaryCategoryId, amountCents: 12000, occurredOn: '2026-02-07' },
  ];
  for (const bill of bills) await insertBill(database, bill);
}

async function readBody<T>(response: Response): Promise<ApiResponse<T>> {
  return response.json() as Promise<ApiResponse<T>>;
}

async function createHttpHarness() {
  const { database } = await createStatsHarness();
  await seedCompareFixture(database);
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
  return { app, env, executionCtx };
}

type HttpHarness = Awaited<ReturnType<typeof createHttpHarness>>;

function send(harness: HttpHarness, path: string) {
  return harness.app.request(
    `http://localhost${path}`,
    { headers: { Origin: 'http://localhost' } },
    harness.env,
    harness.executionCtx,
  );
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('StatsService trends', () => {
  it('aggregates daily buckets and fills missing days with zero', async () => {
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 100, occurredOn: '2026-01-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 40, occurredOn: '2026-01-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 60, occurredOn: '2026-01-03' });

    const result = await service.trend(principal, {
      granularity: 'day',
      startDate: '2026-01-01',
      endDate: '2026-01-03',
    });
    expect(result).toEqual([
      { date: '2026-01-01', incomeCents: 100, expenseCents: 40, balanceCents: 60 },
      { date: '2026-01-02', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      { date: '2026-01-03', incomeCents: 0, expenseCents: 60, balanceCents: -60 },
    ]);
  });

  it('fills missing month and year buckets', async () => {
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 200, occurredOn: '2026-01-02' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 50, occurredOn: '2026-02-03' });

    await expect(service.trend(principal, {
      granularity: 'month',
      startDate: '2025-12-01',
      endDate: '2026-02-28',
    })).resolves.toEqual([
      { date: '2025-12', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      { date: '2026-01', incomeCents: 200, expenseCents: 0, balanceCents: 200 },
      { date: '2026-02', incomeCents: 0, expenseCents: 50, balanceCents: -50 },
    ]);
    await expect(service.trend(principal, {
      granularity: 'year',
      startDate: '2025-01-01',
      endDate: '2026-12-31',
    })).resolves.toEqual([
      { date: '2025', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      { date: '2026', incomeCents: 200, expenseCents: 50, balanceCents: 150 },
    ]);
  });

  it('applies an optional direction filter', async () => {
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 100, occurredOn: '2026-01-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 40, occurredOn: '2026-01-01' });

    const result = await service.trend(principal, {
      granularity: 'day',
      startDate: '2026-01-01',
      endDate: '2026-01-01',
      kind: 'expense',
    });
    expect(result).toEqual([
      { date: '2026-01-01', incomeCents: 0, expenseCents: 40, balanceCents: -40 },
    ]);
  });

  it('preserves four-digit years across low-year boundaries', async () => {
    const { service } = await createStatsHarness();

    await expect(service.trend(principal, {
      granularity: 'month',
      startDate: '0001-12-01',
      endDate: '0002-01-31',
    })).resolves.toEqual([
      { date: '0001-12', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      { date: '0002-01', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
    ]);
    await expect(service.trend(principal, {
      granularity: 'year',
      startDate: '0001-01-01',
      endDate: '0002-12-31',
    })).resolves.toEqual([
      { date: '0001', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
      { date: '0002', incomeCents: 0, expenseCents: 0, balanceCents: 0 },
    ]);
  });

  it.each([
    { granularity: 'week', startDate: '2026-01-01', endDate: '2026-01-02' },
    { granularity: 'day', startDate: '2026-02-01', endDate: '2026-01-01' },
    { granularity: 'day', startDate: '2020-01-01', endDate: '2025-01-02' },
    { granularity: 'day', startDate: '2026-02-30', endDate: '2026-03-01' },
  ])('rejects invalid trend query %#', async (query) => {
    const { service } = await createStatsHarness();
    await expect(service.trend(principal, query as Parameters<StatsService['trend']>[1]))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('StatsService category shares', () => {
  it('aggregates category amounts and percentages', async () => {
    const { database, service } = await createStatsHarness();
    await seedCompareFixture(database);

    const january = await service.categories(principal, {
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      kind: 'expense',
    });
    expect(january.map(({ category, amountCents, percentage }) => ({
      name: category.name,
      amountCents,
      percentage,
    }))).toEqual([
      { name: '餐饮', amountCents: 1500, percentage: 50 },
      { name: '其他', amountCents: 1500, percentage: 50 },
    ]);

    const february = await service.categories(principal, {
      startDate: '2026-02-01',
      endDate: '2026-02-28',
      kind: 'expense',
    });
    expect(february.map(({ category, amountCents, percentage }) => ({
      name: category.name,
      amountCents,
      percentage,
    }))).toEqual([
      { name: '其他', amountCents: 2000, percentage: 80 },
      { name: '餐饮', amountCents: 500, percentage: 20 },
    ]);
  });

  it('returns no category rows when the period has no data', async () => {
    const { service } = await createStatsHarness();
    await expect(service.categories(principal, {
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      kind: 'expense',
    })).resolves.toEqual([]);
  });

  it('returns category details sorted by amount descending', async () => {
    const { database, service } = await createStatsHarness();
    await seedCompareFixture(database);
    await insertBill(database, {
      kind: 'expense',
      categoryId: foodCategoryId,
      amountCents: 800,
      occurredOn: '2026-01-20',
    });

    const details = await service.categoryBills(principal, {
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      kind: 'expense',
      categoryId: foodCategoryId,
    });
    expect(details.map((item) => item.amountCents)).toEqual([1500, 800]);
    expect(details[0]).toMatchObject({ occurredOn: '2026-01-05' });
  });

  it('keeps rounded category shares within 0.01 of 100 percent', async () => {
    const { database, service } = await createStatsHarness();
    const categoryIds = Array.from({ length: 6 }, () => crypto.randomUUID());
    await database.batch(categoryIds.map((id, index) => ({
      sql: `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key,
                                  sort_order, is_active, is_system, created_at, updated_at)
            VALUES (?, ?, 'expense', ?, ?, 'sage', 'more', ?, 1, 0, ?, ?)`,
      params: [id, ledgerId, `测试${index}`, `测试${index}`, index, timestamp, timestamp],
    })));
    for (const categoryId of categoryIds) {
      await insertBill(database, {
        kind: 'expense',
        categoryId,
        amountCents: 100,
        occurredOn: '2026-01-01',
      });
    }

    const result = await service.categories(principal, {
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      kind: 'expense',
    });
    const percentageTotal = result.reduce((sum, row) => sum + row.percentage, 0);
    expect(result).toHaveLength(6);
    expect(Math.abs(percentageTotal - 100)).toBeLessThanOrEqual(0.01);
  });
});

describe('StatsService manual month comparison', () => {
  it('compares totals and categories with signed differences and percentages', async () => {
    const { database, service } = await createStatsHarness();
    await seedCompareFixture(database);

    const result = await service.compare(principal, {
      monthA: '2026-01',
      monthB: '2026-02',
      kind: 'expense',
    });
    expect(result.totals).toEqual({
      income: { a: 10000, b: 12000, difference: -2000, higher: 'b', percentage: -16.67 },
      expense: { a: 3000, b: 2500, difference: 500, higher: 'a', percentage: 20 },
      balance: { a: 7000, b: 9500, difference: -2500, higher: 'b', percentage: -26.32 },
    });
    expect(result.categories.map(({ category, value }) => ({ name: category.name, value }))).toEqual([
      {
        name: '餐饮',
        value: { a: 1500, b: 500, difference: 1000, higher: 'a', percentage: 200 },
      },
      {
        name: '其他',
        value: { a: 1500, b: 2000, difference: -500, higher: 'b', percentage: -25 },
      },
    ]);
  });

  it('uses null percentage when the comparison base is zero', async () => {
    const { database, service } = await createStatsHarness();
    await seedCompareFixture(database);

    const result = await service.compare(principal, {
      monthA: '2026-01',
      monthB: '2026-03',
      kind: 'expense',
    });
    expect(result.totals.expense).toEqual({ a: 3000, b: 0, difference: 3000, higher: 'a', percentage: null });
    expect(result.categories[0]).toMatchObject({
      category: { name: '餐饮' },
      value: { a: 1500, b: 0, difference: 1500, higher: 'a', percentage: null },
    });
  });

  it('keeps equal values neutral', async () => {
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 100, occurredOn: '2026-01-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 100, occurredOn: '2026-02-01' });

    const result = await service.compare(principal, {
      monthA: '2026-01',
      monthB: '2026-02',
      kind: 'expense',
    });
    expect(result.totals.expense).toEqual({ a: 100, b: 100, difference: 0, higher: 'tie', percentage: 0 });
    expect(result.categories[0]?.value.higher).toBe('tie');
  });

  it('rejects comparing a month with itself', async () => {
    const { service } = await createStatsHarness();
    await expect(service.compare(principal, {
      monthA: '2026-01',
      monthB: '2026-01',
      kind: 'expense',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('StatsService manual period comparison', () => {
  it('compares full calendar years', async () => {
    const { database, service } = await createStatsHarness();
    await seedCompareFixture(database);
    await insertBill(database, {
      kind: 'expense',
      categoryId: expenseOtherId,
      amountCents: 700,
      occurredOn: '2025-06-15',
    });

    const result = await service.comparePeriods(principal, {
      granularity: 'year',
      periodA: '2026',
      periodB: '2025',
      kind: 'expense',
    });

    expect(result).toMatchObject({
      granularity: 'year',
      periodA: '2026',
      periodB: '2025',
      totals: { expense: { a: 5500, b: 700, difference: 4800, higher: 'a' } },
    });
    expect(result.categories.find(({ category }) => category.id === expenseOtherId)?.value).toMatchObject({
      a: 3500,
      b: 700,
      difference: 2800,
      higher: 'a',
    });
  });

  it('rejects comparing the same period', async () => {
    const { service } = await createStatsHarness();
    await expect(service.comparePeriods(principal, {
      granularity: 'month',
      periodA: '2026-01',
      periodB: '2026-01',
      kind: 'expense',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('StatsService period comparison', () => {
  it('compares month-to-date with the same clamped day in the previous month', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-31T12:00:00.000Z'));
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 1000, occurredOn: '2026-03-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 400, occurredOn: '2026-03-31' });
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 800, occurredOn: '2026-02-01' });
    await insertBill(database, { kind: 'expense', categoryId: expenseOtherId, amountCents: 200, occurredOn: '2026-02-28' });

    const result = await service.periodCompare(principal, { granularity: 'month' });
    expect(result).toMatchObject({
      granularity: 'month',
      currentPeriod: '2026-03',
      previousPeriod: '2026-02',
      currentRange: { start: '2026-03-01', end: '2026-03-31' },
      previousRange: { start: '2026-02-01', end: '2026-02-28' },
    });
    expect(result.totals.income).toEqual({ current: 1000, previous: 800, difference: 200, higher: 'current', percentage: 25 });
    expect(result.totals.expense).toEqual({ current: 400, previous: 200, difference: 200, higher: 'current', percentage: 100 });
    expect(result.totals.balance).toEqual({ current: 600, previous: 600, difference: 0, higher: 'tie', percentage: 0 });
  });

  it('compares year-to-date with a leap-day-clamped previous year', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-02-29T12:00:00.000Z'));
    const { database, service } = await createStatsHarness();
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 1000, occurredOn: '2024-02-29' });
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 800, occurredOn: '2023-02-28' });
    await insertBill(database, { kind: 'income', categoryId: incomeOtherId, amountCents: 999, occurredOn: '2023-03-01' });

    const result = await service.periodCompare(principal, { granularity: 'year' });
    expect(result).toMatchObject({
      currentPeriod: '2024',
      previousPeriod: '2023',
      currentRange: { start: '2024-01-01', end: '2024-02-29' },
      previousRange: { start: '2023-01-01', end: '2023-02-28' },
    });
    expect(result.totals.income).toEqual({ current: 1000, previous: 800, difference: 200, higher: 'current', percentage: 25 });
  });
});

describe('DashboardService', () => {
  it('returns month totals, seven trend buckets and the latest five bills', async () => {
    const { database, dashboard } = await createStatsHarness();
    await seedCompareFixture(database);

    const result = await dashboard.get(principal, '2026-01');
    expect(result).toMatchObject({
      month: '2026-01',
      incomeCents: 10000,
      expenseCents: 3000,
      balanceCents: 7000,
    });
    expect(result.trend).toHaveLength(7);
    expect(result.recentBills.map((bill) => bill.occurredOn)).toEqual([
      '2026-01-07',
      '2026-01-06',
      '2026-01-05',
    ]);
  });

  it('rejects an invalid dashboard month', async () => {
    const { dashboard } = await createStatsHarness();
    await expect(dashboard.get(principal, '2026-13')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('stats HTTP routes', () => {
  it('maps dashboard, trend, categories and compare query parameters', async () => {
    const harness = await createHttpHarness();
    const dashboard = await send(harness, '/api/dashboard?month=2026-01');
    const trend = await send(harness, '/api/stats/trend?start_date=2026-01-01&end_date=2026-01-31&granularity=month&kind=expense');
    const categories = await send(harness, '/api/stats/categories?start_date=2026-01-01&end_date=2026-01-31&kind=expense');
    const categoryBills = await send(harness, `/api/stats/category-bills?start_date=2026-01-01&end_date=2026-01-31&kind=expense&category_id=${foodCategoryId}`);
    const compare = await send(harness, '/api/stats/compare?month_a=2026-01&month_b=2026-02&kind=expense');
    const periodCompare = await send(harness, '/api/stats/compare-periods?granularity=year&period_a=2026&period_b=2025&kind=expense');

    await expect(readBody<DashboardSummary>(dashboard)).resolves.toMatchObject({
      data: { month: '2026-01', expenseCents: 3000 },
    });
    await expect(readBody<TrendPoint[]>(trend)).resolves.toMatchObject({
      data: [{ date: '2026-01', expenseCents: 3000 }],
    });
    const categoryBody = await readBody<CategoryStat[]>(categories);
    expect(categoryBody.data).toHaveLength(2);
    expect(categoryBody.data?.[0]).toMatchObject({
      category: { name: '餐饮' },
      amountCents: 1500,
    });
    await expect(readBody<CategoryBillDetail[]>(categoryBills)).resolves.toMatchObject({
      data: [{ amountCents: 1500, occurredOn: '2026-01-05' }],
    });
    await expect(readBody<MonthCompare>(compare)).resolves.toMatchObject({
      data: { monthA: '2026-01', monthB: '2026-02', kind: 'expense' },
    });
    await expect(readBody<ManualCompare>(periodCompare)).resolves.toMatchObject({
      data: { granularity: 'year', periodA: '2026', periodB: '2025', kind: 'expense' },
    });
  });

  it('returns a validation error for identical comparison months', async () => {
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/stats/compare?month_a=2026-01&month_b=2026-01&kind=expense');

    expect(response.status).toBe(400);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('exposes period comparison with a validated granularity', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-15T12:00:00.000Z'));
    const harness = await createHttpHarness();
    const response = await send(harness, '/api/stats/period-compare?granularity=month');

    await expect(readBody<PeriodCompare>(response)).resolves.toMatchObject({
      data: { granularity: 'month', currentPeriod: '2026-02', previousPeriod: '2026-01' },
    });
  });

  it.each([
    '/api/dashboard?month=2026-13',
    '/api/stats/trend?start_date=2026-01-01&end_date=2026-01-31&granularity=week',
    '/api/stats/categories?start_date=2026-02-30&end_date=2026-03-01&kind=expense',
    '/api/stats/category-bills?start_date=2026-01-01&end_date=2026-01-31&kind=expense&category_id=bad',
    '/api/stats/compare-periods?granularity=year&period_a=2026-01&period_b=2025&kind=expense',
    '/api/stats/period-compare?granularity=week',
  ])('rejects invalid HTTP query %s', async (path) => {
    const harness = await createHttpHarness();
    const response = await send(harness, path);

    expect(response.status).toBe(400);
    await expect(readBody<never>(response)).resolves.toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});
