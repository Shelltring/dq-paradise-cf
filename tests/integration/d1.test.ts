import type { D1Database, D1Result } from '@cloudflare/workers-types';
import { describe, expect, it } from 'vitest';
import { createD1Database } from '../../apps/worker/src/db/d1';

class FakeStatement {
  constructor(
    readonly sql: string,
    readonly values: unknown[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new FakeStatement(this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    return { value: this.values[0] } as T;
  }

  async all<T>(): Promise<D1Result<T>> {
    return this.result([{ value: this.values[0] } as T]);
  }

  async run<T>(): Promise<D1Result<T>> {
    return this.result<T>([]);
  }

  private result<T>(results: T[]): D1Result<T> {
    return {
      success: true,
      results,
      meta: {
        duration: 1,
        size_after: 1,
        rows_read: 1,
        rows_written: 1,
        last_row_id: 1,
        changed_db: true,
        changes: 7,
      },
    };
  }
}

function createDatabase() {
  const statements: FakeStatement[] = [];
  const batchStatements: FakeStatement[] = [];
  const client = {
    prepare(sql: string) {
      const statement = new FakeStatement(sql);
      statements.push(statement);
      return statement;
    },
    async batch(prepared: FakeStatement[]) {
      batchStatements.push(...prepared);
      return Promise.all(prepared.map((statement) => statement.all()));
    },
  } as unknown as D1Database;
  return { database: createD1Database(client), statements, batchStatements };
}

describe('D1 database adapter', () => {
  it('reads the affected row count from D1 metadata', async () => {
    const { database } = createDatabase();

    await expect(database.run('UPDATE bills SET amount_cents = ? WHERE id = ?', [100, 'bill-1']))
      .resolves.toEqual({ changes: 7 });
  });

  it('binds values and unwraps first and all results', async () => {
    const { database } = createDatabase();

    await expect(database.get<{ value: string }>('SELECT ? AS value', ['bound']))
      .resolves.toEqual({ value: 'bound' });
    await expect(database.all<{ value: string }>('SELECT ? AS value', ['bound']))
      .resolves.toEqual([{ value: 'bound' }]);
  });

  it('prepares and binds every statement in a batch', async () => {
    const { database, batchStatements } = createDatabase();

    const results = await database.batch([
      { sql: 'SELECT ? AS value', params: ['first'] },
      { sql: 'SELECT ? AS value', params: ['second'] },
    ]);

    expect(results).toEqual([{ changes: 7 }, { changes: 7 }]);
    expect(batchStatements.map((statement) => statement.values))
      .toEqual([['first'], ['second']]);
  });
});
