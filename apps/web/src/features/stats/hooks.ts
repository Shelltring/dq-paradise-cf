import { useQuery } from '@tanstack/react-query';
import type { BillKind } from '@tuanzi/shared';
import { createQueryKeys } from '../../lib/query';
import { fetchCategoryStats, fetchMonthCompare, fetchPeriodCompare, fetchTrend } from './api';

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

export function useMonthCompare(
  userId: string,
  query: { monthA: string; monthB: string; kind: BillKind },
) {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('compare', query),
    queryFn: () => fetchMonthCompare(query),
    enabled: Boolean(userId),
  });
}

export function usePeriodCompare(userId: string, granularity: 'month' | 'year') {
  return useQuery({
    queryKey: createQueryKeys(userId).stats('period', { granularity }),
    queryFn: () => fetchPeriodCompare(granularity),
    enabled: Boolean(userId),
  });
}
