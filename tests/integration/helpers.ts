import type { Database } from '@tuanzi/shared';
import { applyMigrations } from '../../apps/worker/src/db/migrate';
import { SqliteDatabase } from '../../apps/worker/src/db/sqlite';

export async function createTestDatabase(): Promise<Database> {
  const database = new SqliteDatabase();
  await applyMigrations(database);
  return database;
}

export async function seedTwoMemberLedger(database: Database): Promise<{
  ledgerId: string;
  userAId: string;
  userBId: string;
}> {
  const ledgerId = '00000000-0000-4000-8000-000000000001';
  const userAId = '00000000-0000-4000-8000-000000000010';
  const userBId = '00000000-0000-4000-8000-000000000011';
  const timestamp = '2026-11-26T00:00:00.000Z';
  await database.batch([
    {
      sql: `INSERT OR IGNORE INTO users (id, legacy_id, nickname, disabled, created_at, updated_at)
            VALUES (?, ?, '测试用户 A', 0, ?, ?)`,
      params: [userAId, '10001', timestamp, timestamp],
    },
    {
      sql: `INSERT OR IGNORE INTO users (id, legacy_id, nickname, disabled, created_at, updated_at)
            VALUES (?, ?, '测试用户 B', 0, ?, ?)`,
      params: [userBId, '10002', timestamp, timestamp],
    },
    {
      sql: `INSERT OR IGNORE INTO user_identities (provider, subject, user_id, created_at)
            VALUES ('cloudflare-access', ?, ?, ?)`,
      params: ['one@example.test', userAId, timestamp],
    },
    {
      sql: `INSERT OR IGNORE INTO user_identities (provider, subject, user_id, created_at)
            VALUES ('cloudflare-access', ?, ?, ?)`,
      params: ['two@example.test', userBId, timestamp],
    },
    {
      sql: `INSERT OR IGNORE INTO ledger_members (ledger_id, user_id, role, created_at)
            VALUES (?, ?, 'member', ?)`,
      params: [ledgerId, userAId, timestamp],
    },
    {
      sql: `INSERT OR IGNORE INTO ledger_members (ledger_id, user_id, role, created_at)
            VALUES (?, ?, 'member', ?)`,
      params: [ledgerId, userBId, timestamp],
    },
  ]);
  return { ledgerId, userAId, userBId };
}
