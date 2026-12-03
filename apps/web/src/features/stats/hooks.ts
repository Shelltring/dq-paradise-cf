import { useQuery } from '@tanstack/react-query';
import type { BillKind } from '@tuanzi/shared';
import { createQueryKeys } from '../../lib/query';
import { fetchCategoryBills, fetchCategoryStats, fetchManualCompare, fetchTrend } from './api';

export function useStatsTrend(
  userId: string,
  query: { startDate: string; endDate: string; granularity: 'day' | 'month' | 'year'; kind?: BillKind | undefined },
) {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('trend', query),
    queryFn: () => fetchTrend(query),
    enabled: Boolean(userId),
  });
}

export function useCategoryStats(
  userId: string,
  query: { startDate: string; endDate: string; kind: BillKind },
) {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('categories', query),
    queryFn: () => fetchCategoryStats(query),
    enabled: Boolean(userId),
  });
}

export function useCategoryBills(
  userId: string,
  query: { startDate: string; endDate: string; kind: BillKind; categoryId: string | null },
) {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('category-bills', query),
    queryFn: () => fetchCategoryBills({ ...query, categoryId: query.categoryId ?? '' }),
    enabled: Boolean(userId) && Boolean(query.categoryId),
  });
}

export function useManualCompare(
  userId: string,
  query: { granularity: 'month' | 'year'; periodA: string; periodB: string; kind: BillKind },
  enabled = true,
) {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('compare-periods', query),
    queryFn: () => fetchManualCompare(query),
    enabled: enabled && Boolean(userId) && Boolean(query.periodA) && Boolean(query.periodB),
  });
}
