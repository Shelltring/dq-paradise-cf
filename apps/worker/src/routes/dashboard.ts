import { Hono } from 'hono';
import type { ZodType, ZodTypeDef } from 'zod';
import { dashboardHttpQuerySchema } from '@tuanzi/shared';
import { requirePrincipal } from '../auth/provider';
import type { AppEnv } from '../http/errors';
import { HttpError, sendSuccess } from '../http/errors';
import type { DashboardService } from '../services/dashboard';

function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '概览参数不合法');
  return result.data;
}

export function createDashboardRoutes(service: DashboardService) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/dashboard', async (c) => {
    const principal = await requirePrincipal(c);
    const query = parse(dashboardHttpQuerySchema, c.req.query());
    return sendSuccess(c, await service.get(principal, query.month));
  });

  return routes;
}
