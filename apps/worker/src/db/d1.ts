import type { D1Database } from '@cloudflare/workers-types';
import type { Database, SqlStatement, SqlValue } from '@tuanzi/shared';

function prepare(database: D1Database, sql: string, params?: SqlValue[]) {
  const statement = database.prepare(sql);
  return params?.length ? statement.bind(...params) : statement;
}

export function createD1Database(database: D1Database): Database {
  return {
    async run(sql: string, params?: SqlValue[]) {
      const result = await prepare(database, sql, params).run();
      return { changes: Number(result.meta.changes) };
    },
    async get<T>(sql: string, params?: SqlValue[]) {
      return prepare(database, sql, params).first<T>();
    },
    async all<T>(sql: string, params?: SqlValue[]) {
      const result = await prepare(database, sql, params).all<T>();
      return result.results;
    },
    async batch(statements: SqlStatement[]) {
      const results = await database.batch(
        statements.map((statement) => prepare(database, statement.sql, statement.params)),
      );
      return results.map((result) => ({ changes: Number(result.meta.changes) }));
    },
  };
}
