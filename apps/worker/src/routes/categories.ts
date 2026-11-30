import { Hono } from 'hono';
import type { ZodType } from 'zod';
import type { CategoryInput } from '@tuanzi/shared';
import {
  categoryIdSchema,
  categoryInputSchema,
  categoryListQuerySchema,
  categorySetActiveSchema,
  categoryUpdateSchema,
} from '@tuanzi/shared';
import { requirePrincipal } from '../auth/provider';
import type { CategoryService } from '../services/categories';
import type { AppEnv } from '../http/errors';
import { HttpError, sendSuccess } from '../http/errors';

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '类型参数不合法');
  return result.data;
}

function toCategoryInput(data: {
  kind: CategoryInput['kind'];
  name: string;
  colorKey: CategoryInput['colorKey'];
  iconKey: CategoryInput['iconKey'];
  sortOrder?: number | undefined;
}): CategoryInput {
  const input: CategoryInput = {
    kind: data.kind,
    name: data.name,
    colorKey: data.colorKey,
    iconKey: data.iconKey,
  };
  if (data.sortOrder !== undefined) input.sortOrder = data.sortOrder;
  return input;
}

export function createCategoryRoutes(service: CategoryService) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/categories/list', async (c) => {
    const query = parse(categoryListQuerySchema, c.req.query());
    const principal = await requirePrincipal(c);
    const categories = await service.list(
      principal,
      query.kind,
      query.include_inactive === 'true',
    );
    return sendSuccess(c, categories);
  });

  routes.post('/api/categories/create', async (c) => {
    const principal = await requirePrincipal(c);
    const input = toCategoryInput(parse(categoryInputSchema, c.get('body')));
    return sendSuccess(c, await service.create(principal, input), 201);
  });

  routes.post('/api/categories/update', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(categoryUpdateSchema, c.get('body'));
    const category = await service.update(principal, data.id, toCategoryInput(data));
    return sendSuccess(c, category);
  });

  routes.post('/api/categories/set-active', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(categorySetActiveSchema, c.get('body'));
    const category = await service.setActive(principal, data.id, data.isActive);
    return sendSuccess(c, category);
  });

  routes.post('/api/categories/delete', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(categoryIdSchema, c.get('body'));
    return sendSuccess(c, await service.remove(principal, data.id));
  });

  return routes;
}
