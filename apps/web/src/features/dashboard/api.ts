import type { DashboardSummary } from '@tuanzi/shared';
import { apiClient } from '../../lib/api';

export function fetchDashboard(month: string): Promise<DashboardSummary> {
  return apiClient.get<DashboardSummary>('/api/dashboard', { month });
}
