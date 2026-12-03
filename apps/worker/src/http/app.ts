import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { Database } from '@tuanzi/shared';
import type { AuthProvider } from '../auth/provider';
import { AuthService } from '../auth/service';
import { BackupService } from '../services/backup';
import { BillService } from '../services/bills';
import { CategoryService } from '../services/categories';
import { DashboardService } from '../services/dashboard';
import { StatsService } from '../services/stats';
import type { PasswordAuthService } from '../services/password-auth';
import { createAuthRoutes } from '../routes/auth';
import { createBackupRoutes } from '../routes/backup';
import { createBillRoutes } from '../routes/bills';
import { createCategoryRoutes } from '../routes/categories';
import { createDashboardRoutes } from '../routes/dashboard';
import { createStatsRoutes } from '../routes/stats';
import type { WorkerEnv } from '../env';
import type { AppEnv } from './errors';
import { HttpError, sendError } from './errors';
import { traceMiddleware } from './trace';
import { jsonBodyMiddleware } from './validate';

interface AppDependencies {
  database: Database;
  auth: AuthProvider;
  env: WorkerEnv;
  passwordAuth?: PasswordAuthService;
}

const methodGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'POST') {
    c.header('Allow', 'GET, POST');
    throw new HttpError('METHOD_NOT_ALLOWED');
  }
  await next();
};

function safeErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_:-]{0,63}$/.test(code) ? code : undefined;
}

export function createApp(deps: AppDependencies): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.onError((error, c) => {
    const httpError = error instanceof HttpError ? error : new HttpError('INTERNAL_ERROR');
    if (!(error instanceof HttpError)) {
      const errorCode = safeErrorCode(error);
      console.error(JSON.stringify({
        traceId: c.get('traceId'),
        event: 'unhandled_error',
        errorName: error instanceof Error ? error.name : 'UnknownError',
        ...(errorCode ? { errorCode } : {}),
      }));
    }
    return sendError(c, httpError);
  });

  app.notFound((c) => sendError(c, new HttpError('NOT_FOUND')));
  app.use('*', traceMiddleware);
  app.use('/api/*', methodGuard, jsonBodyMiddleware);

  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/auth/login' || c.req.path === '/api/auth/logout') {
      await next();
      return;
    }
    const principal = await deps.auth.authenticate(c);
    c.set('principal', principal);
    await next();
  });

  const authService = new AuthService(deps.database);
  app.route('/', createAuthRoutes({
    auth: deps.auth,
    service: authService,
    ...(deps.passwordAuth ? { passwordAuth: deps.passwordAuth } : {}),
  }));
  app.route('/', createBackupRoutes(new BackupService(deps.database)));
  app.route('/', createBillRoutes(new BillService(deps.database)));
  app.route('/', createCategoryRoutes(new CategoryService(deps.database)));
  app.route('/', createDashboardRoutes(new DashboardService(deps.database)));
  app.route('/', createStatsRoutes(new StatsService(deps.database)));
  return app;
}
