export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  params?: SqlValue[];
}

export interface DatabaseWriteResult {
  changes: number;
}

export interface Database {
  run(sql: string, params?: SqlValue[]): Promise<DatabaseWriteResult>;
  get<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  batch(statements: SqlStatement[]): Promise<DatabaseWriteResult[]>;
}
