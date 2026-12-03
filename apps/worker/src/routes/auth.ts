import { Hono } from 'hono';
import type { LogoutResult } from '@tuanzi/shared';
import { loginInputSchema } from '@tuanzi/shared';
import type { AuthProvider } from '../auth/provider';
import { requirePrincipal } from '../auth/provider';
import type { AuthService } from '../auth/service';
import type { PasswordAuthService } from '../services/password-auth';
import type { AppEnv } from '../http/errors';
import { HttpError, sendSuccess } from '../http/errors';

interface AuthRouteDependencies {
  auth: AuthProvider;
  service: AuthService;
  passwordAuth?: PasswordAuthService;
}

export function createAuthRoutes(deps: AuthRouteDependencies) {
  const routes = new Hono<AppEnv>();

  routes.post('/api/auth/login', async (c) => {
    if (!deps.passwordAuth) throw new HttpError('NOT_FOUND');
    const parsed = loginInputSchema.safeParse(c.get('body'));
    if (!parsed.success) throw new HttpError('VALIDATION_ERROR', '邮箱或密码格式不合法');
    const ip = c.req.header('CF-Connecting-IP')
      ?? c.req.header('X-Forwarded-For')?.split(',', 1)[0]?.trim()
      ?? 'unknown';
    const result = await deps.passwordAuth.login(parsed.data, ip);
    c.header('Set-Cookie', result.cookie);
    return sendSuccess(c, result.me);
  });

  routes.get('/api/auth/me', async (c) => {
    const principal = await requirePrincipal(c);
    return sendSuccess(c, await deps.service.me(principal));
  });

  routes.post('/api/auth/logout', async (c) => {
    if (deps.passwordAuth) c.header('Set-Cookie', deps.passwordAuth.clearCookie());
    const result: LogoutResult = { logoutUrl: deps.auth.getLogoutUrl() };
    return sendSuccess(c, result);
  });

  return routes;
}
