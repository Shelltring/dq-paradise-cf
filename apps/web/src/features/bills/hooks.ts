import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Bill, BillListQuery, CreateBillInput, UpdateBillInput } from '@tuanzi/shared';
import { createQueryKeys, invalidateLedgerData } from '../../lib/query';
import { createBill, deleteBill, fetchBills, fetchCategories, updateBill } from './api';

export function useBills(userId: string, query: BillListQuery) {
  return useQuery({
    queryKey: createQueryKeys(userId).bills(query as Record<string, unknown>),
    queryFn: () => fetchBills(query),
    enabled: Boolean(userId),
  });
}

export function useActiveCategories(userId: string) {
  return useQuery({
    queryKey: createQueryKeys(userId).categories(undefined, true),
    queryFn: () => fetchCategories(true),
    enabled: Boolean(userId),
  });
}

export function useBillMutations(userId: string) {
  const queryClient = useQueryClient();
  const changed = async () => {
    await invalidateLedgerData(userId);
    await queryClient.invalidateQueries({ queryKey: createQueryKeys(userId).categories() });
  };
  return {
    create: useMutation({
      mutationFn: (input: CreateBillInput): Promise<Bill> => createBill(input),
      onSuccess: changed,
    }),
    update: useMutation({
      mutationFn: (input: UpdateBillInput): Promise<Bill> => updateBill(input),
      onSuccess: changed,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteBill(id),
      onSuccess: changed,
    }),
  };
}
