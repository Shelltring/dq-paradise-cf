import type { Category, CategoryInput } from '@tuanzi/shared';
import { apiClient } from '../../lib/api';

export function fetchCategories(includeInactive = true): Promise<Category[]> {
  return apiClient.get<Category[]>('/api/categories/list', { include_inactive: includeInactive });
}

export function createCategory(input: CategoryInput): Promise<Category> {
  return apiClient.post<Category>('/api/categories/create', input);
}

export function updateCategory(id: string, input: CategoryInput): Promise<Category> {
  return apiClient.post<Category>('/api/categories/update', { id, ...input });
}

export function setCategoryActive(id: string, isActive: boolean): Promise<Category> {
  return apiClient.post<Category>('/api/categories/set-active', { id, isActive });
}

export function removeCategory(id: string): Promise<{ movedBillCount: number }> {
  return apiClient.post<{ movedBillCount: number }>('/api/categories/delete', { id });
}
