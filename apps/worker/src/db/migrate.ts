import type { Database, SqlStatement } from '@tuanzi/shared';
import initSql from '../../../../db/migrations/0001_init.sql?raw';
import indexesSql from '../../../../db/migrations/0002_indexes.sql?raw';
import authSql from '../../../../db/migrations/0003_auth.sql?raw';

const migrations = [initSql, indexesSql, authSql];

function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let quote: "'" | '"' | '`' | null = null;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index] ?? '';
    const next = sql[index + 1] ?? '';
    if (lineComment) {
      current += char;
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      current += char;
      if (char === '*' && next === '/') {
        current += next;
        index += 1;
        blockComment = false;
      }
      continue;
    }
    if (quote) {
      current += char;
      if (char === quote) {
        if (next === quote) {
          current += next;
          index += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (char === '-' && next === '-') {
      current += char + next;
      index += 1;
      lineComment = true;
    } else if (char === '/' && next === '*') {
      current += char + next;
      index += 1;
      blockComment = true;
    } else if (char === "'" || char === '"' || char === '`') {
      current += char;
      quote = char;
    } else if (char === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

export async function applyMigrations(database: Database): Promise<void> {
  for (const migration of migrations) {
    const statements: SqlStatement[] = splitStatements(migration).map((sql) => ({ sql }));
    await database.batch(statements);
  }
}
