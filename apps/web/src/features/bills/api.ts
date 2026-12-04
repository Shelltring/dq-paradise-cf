import type {
  Bill,
  BillListQuery,
  BillListResult,
  Category,
  CreateBillInput,
  UpdateBillInput,
} from '@tuanzi/shared';
import { apiClient } from '../../lib/api';

export function fetchBills(query: BillListQuery): Promise<BillListResult> {
  return apiClient.get<BillListResult>('/api/bills', {
    month: query.month,
    start_date: query.startDate,
    end_date: query.endDate,
    kind: query.kind,
    category_id: query.categoryId,
    creator_id: query.creatorId,
    note: query.note,
    page: query.page,
    page_size: query.pageSize,
  });
}

export function fetchCategories(includeInactive = true): Promise<Category[]> {
  return apiClient.get<Category[]>('/api/categories/list', { include_inactive: includeInactive });
}

export function createBill(input: CreateBillInput): Promise<Bill> {
  return apiClient.post<Bill>('/api/bills/create', input);
}

export function updateBill(input: UpdateBillInput): Promise<Bill> {
  return apiClient.post<Bill>('/api/bills/update', input);
}

export function deleteBill(id: string): Promise<{ deleted: boolean }> {
  return apiClient.post<{ deleted: boolean }>('/api/bills/delete', { id });
}
