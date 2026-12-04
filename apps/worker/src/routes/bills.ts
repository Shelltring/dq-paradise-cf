import { Hono } from 'hono';
import type { ZodType, ZodTypeDef } from 'zod';
import type { BillKind, BillListQuery, CreateBillInput, UpdateBillInput } from '@tuanzi/shared';
import {
  billIdSchema,
  billListHttpQuerySchema,
  createBillInputSchema,
  updateBillInputSchema,
} from '@tuanzi/shared';
import { requirePrincipal } from '../auth/provider';
import type { AppEnv } from '../http/errors';
import { HttpError, sendSuccess } from '../http/errors';
import type { BillService } from '../services/bills';

function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '账单参数不合法');
  return result.data;
}

interface ParsedBillInput {
  kind: BillKind;
  categoryId: string;
  amount: string;
  occurredOn: string;
  note?: string | undefined;
  payChannel?: string | undefined;
  confirmFuture?: boolean | undefined;
}

function toCreateBillInput(data: ParsedBillInput): CreateBillInput {
  const input: CreateBillInput = {
    kind: data.kind,
    categoryId: data.categoryId,
    amount: data.amount,
    occurredOn: data.occurredOn,
  };
  if (data.note !== undefined) input.note = data.note;
  if (data.payChannel !== undefined) input.payChannel = data.payChannel;
  if (data.confirmFuture !== undefined) input.confirmFuture = data.confirmFuture;
  return input;
}

function toBillListQuery(data: {
  month?: string | undefined;
  start_date?: string | undefined;
  end_date?: string | undefined;
  kind?: BillListQuery['kind'];
  category_id?: string | undefined;
  creator_id?: string | undefined;
  note?: string | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}): BillListQuery {
  const query: BillListQuery = {};
  if (data.month !== undefined) query.month = data.month;
  if (data.start_date !== undefined) query.startDate = data.start_date;
  if (data.end_date !== undefined) query.endDate = data.end_date;
  if (data.kind !== undefined) query.kind = data.kind;
  if (data.category_id !== undefined) query.categoryId = data.category_id;
  if (data.creator_id !== undefined) query.creatorId = data.creator_id;
  if (data.note !== undefined) query.note = data.note;
  if (data.page !== undefined) query.page = data.page;
  if (data.page_size !== undefined) query.pageSize = data.page_size;
  return query;
}

export function createBillRoutes(service: BillService) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/bills', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toBillListQuery(parse(billListHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.list(principal, query));
  });

  routes.post('/api/bills/create', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(createBillInputSchema, c.get('body'));
    return sendSuccess(c, await service.create(principal, toCreateBillInput(data)), 201);
  });

  routes.post('/api/bills/update', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(updateBillInputSchema, c.get('body'));
    const input: UpdateBillInput = { ...toCreateBillInput(data), id: data.id };
    return sendSuccess(c, await service.update(principal, input));
  });

  routes.post('/api/bills/delete', async (c) => {
    const principal = await requirePrincipal(c);
    const data = parse(billIdSchema, c.get('body'));
    await service.remove(principal, data.id);
    return sendSuccess(c, { deleted: true });
  });

  return routes;
}
