import type { ExecutionContext } from '@cloudflare/workers-types';
import { createAccessAuth } from './auth/access';
import { createDevAuth } from './auth/dev';
import { createD1Database } from './db/d1';
import type { WorkerEnv } from './env';
import { createApp } from './http/app';

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!isApiPath(url.pathname)) {
      const assetRequest = request as unknown as Parameters<WorkerEnv['ASSETS']['fetch']>[0];
      return env.ASSETS.fetch(assetRequest) as unknown as Response;
    }

    const database = createD1Database(env.DB);
    const auth = env.ENVIRONMENT === 'local'
      ? createDevAuth(database)
      : createAccessAuth(database);
    const app = createApp({ database, auth, env });
    return app.request(request, undefined, env, ctx);
  },
};
