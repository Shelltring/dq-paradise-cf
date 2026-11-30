import type { CategoryStat } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

export function CategoryDonut({ data, kind }: { data: CategoryStat[]; kind: 'expense' | 'income' }) {
  const visible = data.slice(0, 5);
  const rest = data.slice(5);
  const restAmount = rest.reduce((sum, item) => sum + item.amountCents, 0);
  const restPercent = rest.reduce((sum, item) => sum + item.percentage, 0);
  let cursor = 0;
  const stops = visible.map((item) => {
    const start = cursor;
    cursor += item.percentage;
    return `var(--color-${item.category.colorKey}) ${start}% ${cursor}%`;
  });
  if (rest.length) stops.push(`var(--color-slate) ${cursor}% 100%`);
  const total = data.reduce((sum, item) => sum + item.amountCents, 0);
  const summary = data.map((item) => `${item.category.name} ${item.percentage}%`).join('，');

  return (
    <section className="stats-section">
      <div className="section-heading">
        <div>
          <p className="section-heading__eyebrow">CATEGORY · 分类占比</p>
          <h2>{kind === 'expense' ? '钱花去了哪里' : '收入从哪里来'}</h2>
        </div>
      </div>
      {data.length ? (
        <div className="donut-layout">
          <div
            className="donut"
            role="img"
            aria-label={summary}
            style={{ background: `conic-gradient(${stops.join(', ')})` }}
          >
            <span>{formatMoney(total)}</span>
          </div>
          <ul className="donut-legend">
            {visible.map((item) => (
              <li key={item.category.id}>
                <span style={{ background: `var(--color-${item.category.colorKey})` }} aria-hidden="true" />
                <strong>{item.category.name}</strong>
                <small>{item.percentage}% · {formatMoney(item.amountCents)}</small>
              </li>
            ))}
            {rest.length ? (
              <li>
                <span style={{ background: 'var(--color-slate)' }} aria-hidden="true" />
                <strong>其余分类</strong>
                <small>{restPercent.toFixed(2)}% · {formatMoney(restAmount)}</small>
              </li>
            ) : null}
          </ul>
        </div>
      ) : <p className="muted-copy">这个区间还没有分类数据。</p>}
    </section>
  );
}
