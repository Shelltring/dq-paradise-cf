import { useQuery } from '@tanstack/react-query';
import { createQueryKeys } from '../../lib/query';
import { fetchDashboard } from './api';

export function useDashboard(userId: string, month: string) {
  return useQuery({
    queryKey: createQueryKeys(userId).dashboard(month),
    queryFn: () => fetchDashboard(month),
    enabled: Boolean(userId && month),
  });
}
