import type {
  BillKind,
  CategoryStat,
  MonthCompare,
  PeriodCompare,
  TrendPoint,
} from '@tuanzi/shared';
import { apiClient } from '../../lib/api';

export function fetchTrend(query: {
  startDate: string;
  endDate: string;
  granularity: 'day' | 'month' | 'year';
  kind?: BillKind | undefined;
}): Promise<TrendPoint[]> {
  return apiClient.get<TrendPoint[]>('/api/stats/trend', {
    start_date: query.startDate,
    end_date: query.endDate,
    granularity: query.granularity,
    kind: query.kind,
  });
}

export function fetchCategoryStats(query: {
  startDate: string;
  endDate: string;
  kind: BillKind;
}): Promise<CategoryStat[]> {
  return apiClient.get<CategoryStat[]>('/api/stats/categories', {
    start_date: query.startDate,
    end_date: query.endDate,
    kind: query.kind,
  });
}

export function fetchMonthCompare(query: {
  monthA: string;
  monthB: string;
  kind: BillKind;
}): Promise<MonthCompare> {
  return apiClient.get<MonthCompare>('/api/stats/compare', {
    month_a: query.monthA,
    month_b: query.monthB,
    kind: query.kind,
  });
}

export function fetchPeriodCompare(granularity: 'month' | 'year'): Promise<PeriodCompare> {
  return apiClient.get<PeriodCompare>('/api/stats/period-compare', { granularity });
}
