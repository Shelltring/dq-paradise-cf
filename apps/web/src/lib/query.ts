import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
});

export function createQueryKeys(userId: string) {
  return {
    auth: [userId, 'auth'] as const,
    bills: (query: Record<string, unknown> = {}) => [userId, 'bills', query] as const,
    dashboard: (month: string) => [userId, 'dashboard', month] as const,
    categories: (kind?: string, includeInactive = false) => (
      [userId, 'categories', kind ?? 'all', includeInactive] as const
    ),
    stats: (resource: string, query: Record<string, unknown> = {}) => (
      [userId, 'stats', resource, query] as const
    ),
  };
}

export async function invalidateLedgerData(userId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [userId, 'bills'] }),
    queryClient.invalidateQueries({ queryKey: [userId, 'dashboard'] }),
    queryClient.invalidateQueries({ queryKey: [userId, 'categories'] }),
    queryClient.invalidateQueries({ queryKey: [userId, 'stats'] }),
  ]);
}
