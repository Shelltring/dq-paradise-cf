import { Hono } from 'hono';
import type { LogoutResult } from '@tuanzi/shared';
import type { AuthProvider } from '../auth/provider';
import { requirePrincipal } from '../auth/provider';
import type { AuthService } from '../auth/service';
import type { AppEnv } from '../http/errors';
import { sendSuccess } from '../http/errors';

interface AuthRouteDependencies {
  auth: AuthProvider;
  service: AuthService;
}

export function createAuthRoutes(deps: AuthRouteDependencies) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/auth/me', async (c) => {
    const principal = await requirePrincipal(c);
    return sendSuccess(c, await deps.service.me(principal));
  });

  routes.post('/api/auth/logout', async (c) => {
    await requirePrincipal(c);
    const result: LogoutResult = { logoutUrl: deps.auth.getLogoutUrl() };
    return sendSuccess(c, result);
  });

  return routes;
}
