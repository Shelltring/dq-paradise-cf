import type { TrendPoint } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const max = Math.max(1, ...points.flatMap((point) => [point.incomeCents, point.expenseCents]));
  const summary = points.map((point) => (
    `${point.date} 收入 ${formatMoney(point.incomeCents)}，支出 ${formatMoney(point.expenseCents)}`
  )).join('；');
  return (
    <section className="trend-card">
      <div className="section-heading">
        <div>
          <p className="section-heading__eyebrow">近 7 天</p>
          <h2>日子的小波纹</h2>
        </div>
        <div className="trend-legend" aria-hidden="true">
          <span>支出</span><span>收入</span>
        </div>
      </div>
      <div className="trend-chart" role="img" aria-label={summary || '最近 7 天暂无账单'}>
        {points.map((point) => (
          <div className="trend-day" key={point.date}>
            <div className="trend-bars">
              <span
                className="trend-bar trend-bar--expense"
                style={{ height: `${Math.max(2, point.expenseCents / max * 100)}%` }}
              />
              <span
                className="trend-bar trend-bar--income"
                style={{ height: `${Math.max(2, point.incomeCents / max * 100)}%` }}
              />
            </div>
            <small>{point.date.slice(8)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
