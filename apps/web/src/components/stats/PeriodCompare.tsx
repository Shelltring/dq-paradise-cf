import type { PeriodCompare as PeriodCompareData, PeriodMetric } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';

const labels = { income: '收入', expense: '支出', balance: '结余' } as const;

function Metric({ label, value }: { label: string; value: PeriodMetric }) {
  return (
    <article className="period-metric" data-higher={value.higher}>
      <span>{label}</span>
      <strong>{formatMoney(value.current)}</strong>
      <small>
        上期 {formatMoney(value.previous)} · {
          value.percentage === null ? '新增' : `${value.percentage > 0 ? '+' : ''}${value.percentage}%`
        }
      </small>
    </article>
  );
}

export function PeriodCompare({ data, granularity, onChange }: {
  data: PeriodCompareData;
  granularity: 'month' | 'year';
  onChange: (value: 'month' | 'year') => void;
}) {
  return (
    <section className="stats-section">
      <div className="section-heading">
        <div>
          <p className="section-heading__eyebrow">PERIOD · 同期比较</p>
          <h2>{data.previousPeriod} 到 {data.currentPeriod}</h2>
        </div>
        <div className="segmented segmented--compact" role="group" aria-label="同期比较粒度">
          <button type="button" aria-pressed={granularity === 'month'} onClick={() => onChange('month')}>月度</button>
          <button type="button" aria-pressed={granularity === 'year'} onClick={() => onChange('year')}>年度</button>
        </div>
      </div>
      <div className="period-grid">
        {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
          <Metric key={key} label={labels[key]} value={data.totals[key]} />
        ))}
      </div>
    </section>
  );
}
