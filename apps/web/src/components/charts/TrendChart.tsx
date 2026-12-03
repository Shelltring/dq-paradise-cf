import { useState } from 'react';
import type { TrendPoint } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const max = Math.max(1, ...points.flatMap((point) => [point.incomeCents, point.expenseCents]));
  const active = points.find((point) => point.date === hovered || point.date === pinned) ?? null;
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
      <p className="trend-readout" role="status" aria-live="polite">
        {active
          ? `${active.date} · 支出 ${formatMoney(active.expenseCents)} · 收入 ${formatMoney(active.incomeCents)}`
          : '点击或悬停柱状图查看当天金额'}
      </p>
      <div className="trend-chart" role="group" aria-label={summary || '最近 7 天暂无账单'}>
        {points.map((point) => {
          const isActive = active?.date === point.date;
          const amounts = `支出 ${formatMoney(point.expenseCents)}，收入 ${formatMoney(point.incomeCents)}`;
          return (
            <button
              type="button"
              className={`trend-day${isActive ? ' is-active' : ''}`}
              key={point.date}
              aria-label={`${point.date} ${amounts}`}
              aria-pressed={pinned === point.date}
              onMouseEnter={() => setHovered(point.date)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(point.date)}
              onBlur={() => setHovered(null)}
              onClick={() => setPinned((current) => current === point.date ? null : point.date)}
            >
              <span className="trend-bars">
                <span
                  className="trend-bar trend-bar--expense"
                  style={{ height: `${Math.max(2, point.expenseCents / max * 100)}%` }}
                />
                <span
                  className="trend-bar trend-bar--income"
                  style={{ height: `${Math.max(2, point.incomeCents / max * 100)}%` }}
                />
              </span>
              <small>{point.date.slice(8)}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
