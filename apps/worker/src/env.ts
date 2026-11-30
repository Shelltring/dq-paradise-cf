import type { D1Database, Fetcher } from '@cloudflare/workers-types';

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'production';
  DEV_USER_LEGACY_ID: string;
}
