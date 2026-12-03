import type { D1Database, Fetcher } from '@cloudflare/workers-types';

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'production';
  DEV_USER_LEGACY_ID: string;
  AUTH_MODE?: 'access' | 'password';
  SESSION_SECRET?: string;
  AUTH_USER_1_EMAIL?: string;
  AUTH_USER_1_PASSWORD?: string;
  AUTH_USER_2_EMAIL?: string;
  AUTH_USER_2_PASSWORD?: string;
}
