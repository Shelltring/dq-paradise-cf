import type {
  BillKind,
  CategoryBillDetail,
  CategoryStat,
  ManualCompare,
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

export function fetchCategoryBills(query: {
  startDate: string;
  endDate: string;
  kind: BillKind;
  categoryId: string;
}): Promise<CategoryBillDetail[]> {
  return apiClient.get<CategoryBillDetail[]>('/api/stats/category-bills', {
    start_date: query.startDate,
    end_date: query.endDate,
    kind: query.kind,
    category_id: query.categoryId,
  });
}

export function fetchManualCompare(query: {
  granularity: 'month' | 'year';
  periodA: string;
  periodB: string;
  kind: BillKind;
}): Promise<ManualCompare> {
  return apiClient.get<ManualCompare>('/api/stats/compare-periods', {
    granularity: query.granularity,
    period_a: query.periodA,
    period_b: query.periodB,
    kind: query.kind,
  });
}
