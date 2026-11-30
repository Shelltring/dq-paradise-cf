import type { MonthCompare as MonthCompareData, CompareValue } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

const totalLabels = { income: '收入', expense: '支出', balance: '结余' } as const;

function CompareCard({ label, value, monthA, monthB }: {
  label: string;
  value: CompareValue;
  monthA: string;
  monthB: string;
}) {
  return (
    <article className="compare-card">
      <h3>{label}</h3>
      <div className="compare-card__columns">
        <div data-highlighted={value.higher === 'a'} data-side="a">
          <small>{monthA}</small>
          <strong>{formatMoney(value.a)}</strong>
        </div>
        <span className="compare-card__versus">对</span>
        <div data-highlighted={value.higher === 'b'} data-side="b">
          <small>{monthB}</small>
          <strong>{formatMoney(value.b)}</strong>
        </div>
      </div>
      <p>差额 {formatMoney(value.difference)}</p>
    </article>
  );
}

export function MonthCompare({ data }: { data: MonthCompareData }) {
  return (
    <section className="stats-section">
      <div className="section-heading">
        <div>
          <p className="section-heading__eyebrow">MANUAL · 手动对比</p>
          <h2>两个月份，放在一起看</h2>
        </div>
      </div>
      <div className="compare-grid">
        {(Object.keys(totalLabels) as Array<keyof typeof totalLabels>).map((key) => (
          <CompareCard
            key={key}
            label={totalLabels[key]}
            value={data.totals[key]}
            monthA={data.monthA}
            monthB={data.monthB}
          />
        ))}
      </div>
      <div className="category-compare" role="table" aria-label="分类月份对比">
        <div className="category-compare__row category-compare__head" role="row">
          <span role="columnheader">分类</span>
          <span role="columnheader">{data.monthA}</span>
          <span role="columnheader">{data.monthB}</span>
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
    </section>
  );
}
