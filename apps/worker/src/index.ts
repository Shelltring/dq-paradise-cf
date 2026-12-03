import type { ExecutionContext } from '@cloudflare/workers-types';
import { createAccessAuth } from './auth/access';
import { createDevAuth } from './auth/dev';
import { createPasswordAuth } from './auth/password';
import { createD1Database } from './db/d1';
import type { WorkerEnv } from './env';
import { createApp } from './http/app';
import { PasswordAuthService } from './services/password-auth';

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
    const authMode = env.ENVIRONMENT === 'local'
      ? 'dev'
      : env.AUTH_MODE === 'password' ? 'password' : 'access';
    const auth = authMode === 'password'
      ? createPasswordAuth(database, env)
      : authMode === 'dev'
        ? createDevAuth(database)
        : createAccessAuth(database);
    const passwordAuth = authMode === 'password'
      ? new PasswordAuthService(database, env)
      : undefined;
    const app = createApp({
      database,
      auth,
      env,
      ...(passwordAuth ? { passwordAuth } : {}),
    });
    return app.request(request, undefined, env, ctx);
  },
};
