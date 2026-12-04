import { useState } from 'react';
import type { CompareValue, ManualCompare } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

const totalLabels = { income: '收入', expense: '支出' } as const;

function periodLabel(period: string, granularity: ManualCompare['granularity']): string {
  if (granularity === 'year') return `${period}年`;
  const [year = '', month = ''] = period.split('-');
  return `${year}年${Number(month)}月`;
}

function percentageLabel(value: CompareValue): string {
  if (value.percentage === null) return '新增';
  return `${value.percentage > 0 ? '+' : ''}${value.percentage}%`;
}

export function ComparePanel({ data }: { data: ManualCompare }) {
  const [summaryOpen, setSummaryOpen] = useState(false);
  const labelA = periodLabel(data.periodA, data.granularity);
  const labelB = periodLabel(data.periodB, data.granularity);
  return (
    <div className="compare-body">
      <button
        type="button"
        className="compare-summary-toggle"
        aria-expanded={summaryOpen}
        aria-controls="compare-summary"
        onClick={() => setSummaryOpen((current) => !current)}
      >
        收入与支出对比
        <span aria-hidden="true">{summaryOpen ? '⌃' : '⌄'}</span>
      </button>

      {summaryOpen ? (
        <div className="compare-summary" id="compare-summary" aria-label="收入与支出对比">
          {(Object.keys(totalLabels) as Array<keyof typeof totalLabels>).map((key) => {
            const value = data.totals[key];
            return (
              <article className="compare-metric" data-metric={key} key={key}>
                <h3>{totalLabels[key]}</h3>
                <div className="compare-metric__value" data-side="a" data-highlighted={value.higher === 'a'}>
                  <span>A</span>
                  <strong>{formatMoney(value.a)}</strong>
                </div>
                <div className="compare-metric__value" data-side="b" data-highlighted={value.higher === 'b'}>
                  <span>B</span>
                  <strong>{formatMoney(value.b)}</strong>
                </div>
                <p>差 {formatMoney(value.difference)} · {percentageLabel(value)}</p>
              </article>
            );
          })}
        </div>
      ) : null}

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
    </div>
  );
}
