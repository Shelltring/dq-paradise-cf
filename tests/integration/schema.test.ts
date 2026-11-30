import { describe, expect, it } from 'vitest';
import { applyMigrations } from '../../apps/worker/src/db/migrate';
import { createTestDatabase, seedTwoMemberLedger } from './helpers';

const ledgerId = '00000000-0000-4000-8000-000000000001';
const expenseOtherId = '00000000-0000-4000-8000-000000000002';
const incomeOtherId = '00000000-0000-4000-8000-000000000003';

async function insertBill(database: Awaited<ReturnType<typeof createTestDatabase>>, overrides: Record<string, string | number> = {}) {
  const values = {
    id: '00000000-0000-4000-8000-000000000101',
    ledgerId,
    creatorId: '00000000-0000-4000-8000-000000000010',
    kind: 'expense',
    categoryId: expenseOtherId,
    amountCents: 100,
    occurredOn: '2026-11-26',
    ...overrides,
  };
  return database.run(
    `INSERT INTO bills (id, ledger_id, creator_id, kind, category_id, amount_cents, occurred_on, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z')`,
    [values.id, values.ledgerId, values.creatorId, values.kind, values.categoryId, values.amountCents, values.occurredOn],
  );
}

describe('SQLite schema', () => {
  it('enables foreign keys for every test database', async () => {
    const database = await createTestDatabase();
    const result = await database.get<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(result?.foreign_keys).toBe(1);
  });

  it('rejects zero, non-integer and out-of-range amounts', async () => {
    const database = await createTestDatabase();
    await seedTwoMemberLedger(database);
    await expect(insertBill(database, { amountCents: 0 })).rejects.toThrow();
    await expect(insertBill(database, { id: '00000000-0000-4000-8000-000000000102', amountCents: 1.5 })).rejects.toThrow();
    await expect(insertBill(database, { id: '00000000-0000-4000-8000-000000000103', amountCents: 9223372036854775808 })).rejects.toThrow();
  });

  it('rejects invalid calendar dates while accepting a valid leap day', async () => {
    const database = await createTestDatabase();
    await seedTwoMemberLedger(database);
    await expect(insertBill(database, { occurredOn: '2026-13-01' })).rejects.toThrow();
    await expect(insertBill(database, { id: '00000000-0000-4000-8000-000000000102', occurredOn: '2026-02-30' })).rejects.toThrow();
    await expect(insertBill(database, { id: '00000000-0000-4000-8000-000000000103', occurredOn: '2028-02-29' })).resolves.toMatchObject({ changes: 1 });
  });

  it('rejects an invalid bill kind', async () => {
    const database = await createTestDatabase();
    await seedTwoMemberLedger(database);
    await expect(insertBill(database, { kind: 'savings' })).rejects.toThrow();
  });

  it('enforces normalized category names only within the same direction', async () => {
    const database = await createTestDatabase();
    const base = ['00000000-0000-4000-8000-000000000201', ledgerId, '餐饮', '餐饮', 'sage', 'utensils', 10, 1, 0, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'];
    await database.run(
      `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key, sort_order, is_active, is_system, created_at, updated_at)
       VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      base,
    );
    await expect(database.run(
      `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key, sort_order, is_active, is_system, created_at, updated_at)
       VALUES (?, ?, 'expense', '餐饮', '餐饮', 'teal', 'utensils', 11, 1, 0, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z')`,
      ['00000000-0000-4000-8000-000000000202', ledgerId],
    )).rejects.toThrow();
    await expect(database.run(
      `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key, sort_order, is_active, is_system, created_at, updated_at)
       VALUES (?, ?, 'income', '餐饮', '餐饮', 'teal', 'salary', 10, 1, 0, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z')`,
      ['00000000-0000-4000-8000-000000000203', ledgerId],
    )).resolves.toMatchObject({ changes: 1 });
  });

  it('seeds exactly one shared ledger and two protected system categories', async () => {
    const database = await createTestDatabase();
    const ledgers = await database.all<{ id: string }>('SELECT id FROM ledgers');
    const categories = await database.all<{ id: string; kind: string; is_system: number }>(
      'SELECT id, kind, is_system FROM categories WHERE is_system = 1 ORDER BY kind',
    );
    expect(ledgers).toEqual([{ id: ledgerId }]);
    expect(categories).toEqual([
      { id: expenseOtherId, kind: 'expense', is_system: 1 },
      { id: incomeOtherId, kind: 'income', is_system: 1 },
    ]);
  });

  it('can apply migrations repeatedly without duplicating seeds or schema runs', async () => {
    const database = await createTestDatabase();
    await applyMigrations(database);
    await applyMigrations(database);
    const ledgerCount = await database.get<{ count: number }>('SELECT COUNT(*) AS count FROM ledgers');
    const categoryCount = await database.get<{ count: number }>('SELECT COUNT(*) AS count FROM categories');
    const migrationCount = await database.get<{ count: number }>('SELECT COUNT(*) AS count FROM migration_runs');
    expect(ledgerCount?.count).toBe(1);
    expect(categoryCount?.count).toBe(2);
    expect(migrationCount?.count).toBe(0);
  });

  it.each([
    {
      table: 'ledgers',
      sql: 'INSERT INTO ledgers (id, name, created_at) VALUES (NULL, ?, ?)',
      params: ['非法账本', '2026-11-26T00:00:00.000Z'],
    },
    {
      table: 'users',
      sql: 'INSERT INTO users (id, nickname, created_at, updated_at) VALUES (NULL, ?, ?, ?)',
      params: ['非法用户', '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
    },
    {
      table: 'categories',
      sql: `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key, created_at, updated_at)
            VALUES (NULL, ?, 'expense', ?, ?, 'sage', 'utensils', ?, ?)`,
      params: [ledgerId, '非法分类', '非法分类', '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
    },
    {
      table: 'bills',
      sql: `INSERT INTO bills (id, ledger_id, creator_id, kind, category_id, amount_cents, occurred_on, source, created_at, updated_at)
            VALUES (NULL, ?, ?, 'expense', ?, 100, '2026-11-26', 'manual', ?, ?)`,
      params: [ledgerId, '00000000-0000-4000-8000-000000000010', expenseOtherId, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
    },
    {
      table: 'migration_runs',
      sql: 'INSERT INTO migration_runs (id, source_name, source_sha256, status, started_at) VALUES (NULL, ?, ?, ?, ?)',
      params: ['dump.sql', 'sha256', 'running', '2026-11-26T00:00:00.000Z'],
    },
  ])('rejects a NULL primary key in $table', async ({ sql, params }) => {
    const database = await createTestDatabase();
    await seedTwoMemberLedger(database);
    await expect(database.run(sql, params)).rejects.toThrow();
  });

  it('normalizes affected row counts for SQLite batch writes', async () => {
    const database = await createTestDatabase();
    const results = await database.batch([
      {
        sql: `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key,
                                    sort_order, is_active, is_system, created_at, updated_at)
              VALUES (?, ?, 'expense', '批量类型', '批量类型', 'sage', 'more', 0, 1, 0, ?, ?)`,
        params: ['00000000-0000-4000-8000-000000000201', ledgerId,
          '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'],
      },
      {
        sql: 'UPDATE categories SET sort_order = ? WHERE id = ?',
        params: [1, '00000000-0000-4000-8000-000000000201'],
      },
    ]);

    expect(results).toEqual([{ changes: 1 }, { changes: 1 }]);
  });

  it('keeps foreign keys valid and creates the required query indexes', async () => {
    const database = await createTestDatabase();
    await seedTwoMemberLedger(database);
    await insertBill(database);
    const violations = await database.all('PRAGMA foreign_key_check');
    const indexes = await database.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'",
    );
    const names = indexes.map((index) => index.name);
    expect(violations).toEqual([]);
    expect(names).toEqual(expect.arrayContaining([
      'idx_bills_ledger_date',
      'idx_bills_ledger_kind_date',
      'idx_bills_ledger_category_date',
      'idx_bills_ledger_creator_date',
      'idx_bills_legacy_id',
      'idx_categories_ledger_kind_active_sort',
      'idx_ledger_members_user_ledger',
      'idx_migration_runs_source_status',
    ]));
  });
});
