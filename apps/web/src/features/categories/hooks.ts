import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CategoryInput } from '@tuanzi/shared';
import { createQueryKeys, invalidateLedgerData } from '../../lib/query';
import {
  createCategory,
  fetchCategories,
  removeCategory,
  setCategoryActive,
  updateCategory,
} from './api';

export function useCategories(userId: string) {
  return useQuery({
    queryKey: createQueryKeys(userId).categories(undefined, true),
    queryFn: () => fetchCategories(true),
    enabled: Boolean(userId),
  });
}

export function useCategoryMutations(userId: string) {
  const queryClient = useQueryClient();
  const changed = async () => {
    await queryClient.invalidateQueries({ queryKey: [userId, 'categories'] });
    await invalidateLedgerData(userId);
  };
  return {
    create: useMutation({ mutationFn: (input: CategoryInput) => createCategory(input), onSuccess: changed }),
    update: useMutation({
      mutationFn: (input: CategoryInput & { id: string }) => updateCategory(input.id, input),
      onSuccess: changed,
    }),
    setActive: useMutation({
      mutationFn: (input: { id: string; isActive: boolean }) => setCategoryActive(input.id, input.isActive),
      onSuccess: changed,
    }),
    remove: useMutation({ mutationFn: (id: string) => removeCategory(id), onSuccess: changed }),
  };
}
