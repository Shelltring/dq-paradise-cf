import type { ManualCompare } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

function periodLabel(period: string, granularity: ManualCompare['granularity']): string {
  if (granularity === 'year') return `${period}年`;
  const [year = '', month = ''] = period.split('-');
  return `${year}年${Number(month)}月`;
}

export function ComparePanel({ data }: { data: ManualCompare }) {
  const labelA = periodLabel(data.periodA, data.granularity);
  const labelB = periodLabel(data.periodB, data.granularity);
  return (
    <div className="category-compare" role="table" aria-label="分类期间对比">
      <div className="category-compare__row category-compare__head" role="row">
        <span role="columnheader">分类</span>
        <span role="columnheader">{labelA}</span>
        <span role="columnheader">{labelB}</span>
        <span role="columnheader">差额</span>
      </div>
      {data.categories.map(({ category, value }) => (
        <div className="category-compare__row" role="row" data-category-name={category.name} key={category.id}>
          <span role="cell">{category.name}</span>
          <span role="cell" data-side="a" data-highlighted={value.higher === 'a'}>{formatMoney(value.a)}</span>
          <span role="cell" data-side="b" data-highlighted={value.higher === 'b'}>{formatMoney(value.b)}</span>
          <span role="cell">{formatMoney(value.difference)}</span>
        </div>
      ))}
    </div>
  );
}
