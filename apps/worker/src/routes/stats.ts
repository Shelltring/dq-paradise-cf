import { Hono } from 'hono';
import type { ZodType, ZodTypeDef } from 'zod';
import type {
  BillKind,
  CategoryBillsQuery,
  CategoryStatsQuery,
  ManualCompareQuery,
  MonthCompareQuery,
  PeriodCompareQuery,
  TrendQuery,
} from '@tuanzi/shared';
import {
  categoryBillsHttpQuerySchema,
  categoryStatsHttpQuerySchema,
  manualCompareHttpQuerySchema,
  monthCompareHttpQuerySchema,
  periodCompareHttpQuerySchema,
  trendHttpQuerySchema,
} from '@tuanzi/shared';
import { requirePrincipal } from '../auth/provider';
import type { AppEnv } from '../http/errors';
import { HttpError, sendSuccess } from '../http/errors';
import type { StatsService } from '../services/stats';

function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError('VALIDATION_ERROR', '统计参数不合法');
  return result.data;
}

function toTrendQuery(data: {
  start_date: string;
  end_date: string;
  granularity: TrendQuery['granularity'];
  kind?: BillKind | undefined;
}): TrendQuery {
  const query: TrendQuery = {
    granularity: data.granularity,
    startDate: data.start_date,
    endDate: data.end_date,
  };
  if (data.kind !== undefined) query.kind = data.kind;
  return query;
}

function toCategoryStatsQuery(data: {
  start_date: string;
  end_date: string;
  kind: BillKind;
}): CategoryStatsQuery {
  return { startDate: data.start_date, endDate: data.end_date, kind: data.kind };
}

function toCategoryBillsQuery(data: {
  start_date: string;
  end_date: string;
  kind: BillKind;
  category_id: string;
}): CategoryBillsQuery {
  return {
    startDate: data.start_date,
    endDate: data.end_date,
    kind: data.kind,
    categoryId: data.category_id,
  };
}

function toMonthCompareQuery(data: {
  month_a: string;
  month_b: string;
  kind: BillKind;
}): MonthCompareQuery {
  return { monthA: data.month_a, monthB: data.month_b, kind: data.kind };
}

function toManualCompareQuery(data: {
  granularity: ManualCompareQuery['granularity'];
  period_a: string;
  period_b: string;
  kind: BillKind;
}): ManualCompareQuery {
  return {
    granularity: data.granularity,
    periodA: data.period_a,
    periodB: data.period_b,
    kind: data.kind,
  };
}

export function createStatsRoutes(service: StatsService) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/stats/trend', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toTrendQuery(parse(trendHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.trend(principal, query));
  });

  routes.get('/api/stats/categories', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toCategoryStatsQuery(parse(categoryStatsHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.categories(principal, query));
  });

  routes.get('/api/stats/category-bills', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toCategoryBillsQuery(parse(categoryBillsHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.categoryBills(principal, query));
  });

  routes.get('/api/stats/compare', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toMonthCompareQuery(parse(monthCompareHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.compare(principal, query));
  });

  routes.get('/api/stats/compare-periods', async (c) => {
    const principal = await requirePrincipal(c);
    const query = toManualCompareQuery(parse(manualCompareHttpQuerySchema, c.req.query()));
    return sendSuccess(c, await service.comparePeriods(principal, query));
  });

  routes.get('/api/stats/period-compare', async (c) => {
    const principal = await requirePrincipal(c);
    const query: PeriodCompareQuery = parse(periodCompareHttpQuerySchema, c.req.query());
    return sendSuccess(c, await service.periodCompare(principal, query));
  });

  return routes;
}
