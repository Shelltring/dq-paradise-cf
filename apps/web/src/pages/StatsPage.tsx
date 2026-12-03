import { useState } from 'react';
import type { BillKind } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { CategoryDonut } from '../components/stats/CategoryDonut';
import { MonthCompare } from '../components/stats/MonthCompare';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { formatMoney } from '../features/bills/format';
import { useCategoryStats, useMonthCompare, useStatsTrend } from '../features/stats/hooks';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

function shiftMonth(month: string, delta: number): string {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

function monthEnd(month: string): string {
  const date = new Date(`${shiftMonth(month, 1)}-01T00:00:00.000Z`);
  date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

function trendLabel(date: string, granularity: 'day' | 'month' | 'year', currentYear: string): string {
  const [year = '', month = '', day = ''] = date.split('-');
  if (granularity === 'year') return year;
  if (granularity === 'month') {
    return year === currentYear ? `${Number(month)}月` : `${year}年${Number(month)}月`;
  }
  return year === currentYear
    ? `${Number(month)}/${Number(day)}`
    : `${year}/${Number(month)}/${Number(day)}`;
}

export default function StatsPage() {
  const { user, loading } = useAuth();
  const currentMonth = todayInShanghai().slice(0, 7);
  const [kind, setKind] = useState<BillKind>('expense');
  const [monthA, setMonthA] = useState(currentMonth);
  const [monthB, setMonthB] = useState(shiftMonth(currentMonth, -1));
  const [granularity, setGranularity] = useState<'day' | 'month' | 'year'>('month');
  const [hoveredTrend, setHoveredTrend] = useState<string | null>(null);
  const [pinnedTrend, setPinnedTrend] = useState<string | null>(null);
  const userId = user?.id ?? '';
  const year = currentMonth.slice(0, 4);
  const trendRange = granularity === 'day'
    ? { startDate: `${currentMonth}-01`, endDate: monthEnd(currentMonth) }
    : granularity === 'month'
      ? { startDate: `${year}-01-01`, endDate: `${year}-12-31` }
      : { startDate: `${Number(year) - 4}-01-01`, endDate: `${year}-12-31` };
  const trend = useStatsTrend(userId, { ...trendRange, granularity });
  const categories = useCategoryStats(userId, {
    startDate: `${currentMonth}-01`,
    endDate: monthEnd(currentMonth),
    kind,
  });
  const compare = useMonthCompare(userId, { monthA, monthB, kind });

  if (loading) return <Skeleton lines={6} />;
  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;

  const max = Math.max(1, ...(trend.data ?? []).flatMap((point) => [point.incomeCents, point.expenseCents]));
  const activeTrendPoint = (trend.data ?? []).find(
    (point) => point.date === hoveredTrend || point.date === pinnedTrend,
  ) ?? null;

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <p className="section-heading__eyebrow">STATS · 统计</p>
          <h1>看见数字，也看见日子的方向。</h1>
        </div>
        <div className="segmented segmented--compact" role="group" aria-label="收支方向">
          <button type="button" aria-pressed={kind === 'expense'} onClick={() => setKind('expense')}>支出</button>
          <button type="button" aria-pressed={kind === 'income'} onClick={() => setKind('income')}>收入</button>
        </div>
      </header>

      <section className="stats-section">
        <div className="section-heading">
          <div>
            <p className="section-heading__eyebrow">TREND · 趋势</p>
            <h2>时间里的收支波纹</h2>
          </div>
          <div className="segmented segmented--compact" role="group" aria-label="趋势粒度">
            {(['day', 'month', 'year'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={granularity === value} onClick={() => setGranularity(value)}>
                {value === 'day' ? '日' : value === 'month' ? '月' : '年'}
              </button>
            ))}
          </div>
        </div>
        <p className="stats-trend__readout" role="status" aria-live="polite">
          {activeTrendPoint
            ? `${activeTrendPoint.date} · 支出 ${formatMoney(activeTrendPoint.expenseCents)} · 收入 ${formatMoney(activeTrendPoint.incomeCents)}`
            : '点击或悬停柱状图查看具体金额'}
        </p>
        {trend.isLoading ? <Skeleton lines={3} /> : (
          <div className="stats-trend" role="group" aria-label="收支趋势图">
            {(trend.data ?? []).map((point) => {
              const active = hoveredTrend === point.date || pinnedTrend === point.date;
              const amounts = `支出 ${formatMoney(point.expenseCents)}，收入 ${formatMoney(point.incomeCents)}`;
              return (
                <button
                  type="button"
                  className={`stats-trend__point${active ? ' is-active' : ''}`}
                  key={point.date}
                  aria-label={`${point.date} ${amounts}`}
                  aria-pressed={pinnedTrend === point.date}
                  onMouseEnter={() => setHoveredTrend(point.date)}
                  onMouseLeave={() => setHoveredTrend(null)}
                  onFocus={() => setHoveredTrend(point.date)}
                  onBlur={() => setHoveredTrend(null)}
                  onClick={() => setPinnedTrend((current) => current === point.date ? null : point.date)}
                >
                  <span className="stats-trend__bars">
                    <i style={{ height: `${Math.max(2, point.expenseCents / max * 100)}%` }} className="trend-bar--expense" />
                    <i style={{ height: `${Math.max(2, point.incomeCents / max * 100)}%` }} className="trend-bar--income" />
                  </span>
                  <small>{trendLabel(point.date, granularity, year)}</small>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {categories.isLoading ? <Skeleton lines={4} /> : (
        <CategoryDonut data={categories.data ?? []} kind={kind} />
      )}

      <section className="stats-section">
        <div className="manual-controls">
          <label>
            <span>对比月份 A</span>
            <input type="month" value={monthA} onChange={(event) => setMonthA(event.target.value)} />
          </label>
          <button type="button" onClick={() => { setMonthA(monthB); setMonthB(monthA); }}>交换月份</button>
          <label>
            <span>对比月份 B</span>
            <input type="month" value={monthB} onChange={(event) => setMonthB(event.target.value)} />
          </label>
        </div>
        {compare.isError ? (
          <ErrorState
            message={compare.error instanceof ApiError ? compare.error.message : '月份对比加载失败'}
            traceId={compare.error instanceof ApiError ? compare.error.traceId : undefined}
          />
        ) : compare.isLoading || !compare.data ? <Skeleton lines={4} /> : <MonthCompare data={compare.data} />}
      </section>

    </div>
  );
}
