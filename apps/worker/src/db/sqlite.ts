import BetterSqlite3 from 'better-sqlite3';
import type { Database, SqlStatement, SqlValue } from '@tuanzi/shared';

export class SqliteDatabase implements Database {
  private readonly client: BetterSqlite3.Database;

  constructor(filename = ':memory:') {
    this.client = new BetterSqlite3(filename);
    this.client.pragma('foreign_keys = ON');
  }

  async run(sql: string, params?: SqlValue[]) {
    const result = this.client.prepare(sql).run(...(params ?? []));
    return { changes: Number(result.changes) };
  }

  async get<T>(sql: string, params?: SqlValue[]) {
    const row = this.client.prepare(sql).get(...(params ?? []));
    return (row as T | undefined) ?? null;
  }

  async all<T>(sql: string, params?: SqlValue[]) {
    return this.client.prepare(sql).all(...(params ?? [])) as T[];
  }

  async batch(statements: SqlStatement[]) {
    const writeBatch = this.client.transaction((batch: SqlStatement[]) => (
      batch.map((statement) => {
        const result = this.client.prepare(statement.sql).run(...(statement.params ?? []));
        return { changes: Number(result.changes) };
      })
    ));
    return writeBatch(statements);
  }
}
