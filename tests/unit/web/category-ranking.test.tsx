import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CategoryStat } from '@tuanzi/shared';
import { describe, expect, it } from 'vitest';
import { CategoryRanking } from '../../../apps/web/src/components/stats/CategoryRanking';

const data: CategoryStat[] = Array.from({ length: 8 }, (_, index) => ({
  category: {
    id: `category-${index}`,
    legacyId: null,
    kind: 'expense',
    name: `分类${index + 1}`,
    colorKey: 'sage',
    iconKey: 'more',
    isActive: true,
    isSystem: false,
    sortOrder: index,
    billCount: index + 1,
  },
  amountCents: (8 - index) * 100,
  percentage: 100 / 8,
}));

describe('CategoryRanking', () => {
  it('collapses categories after the first six and expands on demand', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <CategoryRanking
          userId="user-1"
          data={data}
          kind="expense"
          startDate="2026-11-01"
          endDate="2026-12-03"
          onRangeChange={() => undefined}
        />
      </QueryClientProvider>,
    );

    expect(container.querySelectorAll('.category-rank')).toHaveLength(6);
    expect(screen.queryByText('分类7')).not.toBeInTheDocument();
    const expand = screen.getByRole('button', { name: '展开其余 2 类' });
    await user.click(expand);
    expect(container.querySelectorAll('.category-rank')).toHaveLength(8);
    expect(screen.getByText('分类7')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '收起' }));
    expect(container.querySelectorAll('.category-rank')).toHaveLength(6);
  });
});
