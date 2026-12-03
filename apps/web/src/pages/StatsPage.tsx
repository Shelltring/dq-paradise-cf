import { useState } from 'react';
import type { BillKind } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { CategoryRanking } from '../components/stats/CategoryRanking';
import { ComparePanel } from '../components/stats/ComparePanel';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { formatMoney, lastDaysRange } from '../features/bills/format';
import { useCategoryStats, useManualCompare, useStatsTrend } from '../features/stats/hooks';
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
  const today = todayInShanghai();
  const currentMonth = today.slice(0, 7);
  const currentYear = currentMonth.slice(0, 4);
  const [kind, setKind] = useState<BillKind>('expense');
  const [categoryRange, setCategoryRange] = useState(() => lastDaysRange(30, today));
  const [compareMode, setCompareMode] = useState<'month' | 'year'>('month');
  const [compareOpen, setCompareOpen] = useState(false);
  const [monthA, setMonthA] = useState(currentMonth);
  const [monthB, setMonthB] = useState(shiftMonth(currentMonth, -1));
  const [yearA, setYearA] = useState(currentYear);
  const [yearB, setYearB] = useState(String(Number(currentYear) - 1));
  const [granularity, setGranularity] = useState<'day' | 'month' | 'year'>('month');
  const [hoveredTrend, setHoveredTrend] = useState<string | null>(null);
  const [pinnedTrend, setPinnedTrend] = useState<string | null>(null);
  const userId = user?.id ?? '';
  const trendRange = granularity === 'day'
    ? { startDate: `${currentMonth}-01`, endDate: monthEnd(currentMonth) }
    : granularity === 'month'
      ? { startDate: `${currentYear}-01-01`, endDate: `${currentYear}-12-31` }
      : { startDate: `${Number(currentYear) - 4}-01-01`, endDate: `${currentYear}-12-31` };
  const trend = useStatsTrend(userId, { ...trendRange, granularity });
  const categories = useCategoryStats(userId, { ...categoryRange, kind });
  const comparePeriodA = compareMode === 'month' ? monthA : yearA;
  const comparePeriodB = compareMode === 'month' ? monthB : yearB;
  const compare = useManualCompare(userId, {
    granularity: compareMode,
    periodA: comparePeriodA,
    periodB: comparePeriodB,
    kind,
  }, compareOpen);

  if (loading) return <Skeleton lines={6} />;
  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;

  const max = Math.max(1, ...(trend.data ?? []).flatMap((point) => [point.incomeCents, point.expenseCents]));
  const activeTrendPoint = (trend.data ?? []).find(
    (point) => point.date === hoveredTrend || point.date === pinnedTrend,
  ) ?? null;
  const yearOptions = Array.from({ length: 10 }, (_, index) => String(Number(currentYear) - index));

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
                  <small>{trendLabel(point.date, granularity, currentYear)}</small>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {categories.isLoading ? <Skeleton lines={4} /> : (
        <CategoryRanking
          userId={userId}
          data={categories.data ?? []}
          kind={kind}
          startDate={categoryRange.startDate}
          endDate={categoryRange.endDate}
          onRangeChange={setCategoryRange}
        />
      )}

      <section className="stats-compare" aria-label="期间对比">
        <div className="section-heading">
          <div>
            <p className="section-heading__eyebrow">COMPARE · 手动对比</p>
            <h2>两个期间，放在一起看</h2>
          </div>
          <button
            type="button"
            className="compare-toggle"
            aria-expanded={compareOpen}
            aria-controls="compare-content"
            onClick={() => setCompareOpen((current) => !current)}
          >
            {compareOpen ? '收起对比' : '展开对比'}
            <span aria-hidden="true">{compareOpen ? '⌃' : '⌄'}</span>
          </button>
        </div>

        {compareOpen ? (
          <div className="compare-content" id="compare-content">
            <div className="segmented segmented--compact" role="group" aria-label="对比粒度">
              <button type="button" aria-pressed={compareMode === 'month'} onClick={() => setCompareMode('month')}>月度</button>
              <button type="button" aria-pressed={compareMode === 'year'} onClick={() => setCompareMode('year')}>年度</button>
            </div>

            <div className="compare-period-row">
              <label>
                <span>对比期 A</span>
                {compareMode === 'month' ? (
                  <input
                    type="month"
                    value={monthA}
                    onChange={(event) => {
                      if (event.target.value) setMonthA(event.target.value);
                    }}
                  />
                ) : (
                  <select value={yearA} onChange={(event) => setYearA(event.target.value)}>
                    {yearOptions.map((value) => <option key={value} value={value}>{value}年</option>)}
                  </select>
                )}
              </label>
              <button
                type="button"
                className="compare-swap"
                aria-label="交换对比期"
                onClick={() => {
                  if (compareMode === 'month') {
                    setMonthA(monthB);
                    setMonthB(monthA);
                  } else {
                    setYearA(yearB);
                    setYearB(yearA);
                  }
                }}
              >
                ⇄
              </button>
              <label>
                <span>对比期 B</span>
                {compareMode === 'month' ? (
                  <input
                    type="month"
                    value={monthB}
                    onChange={(event) => {
                      if (event.target.value) setMonthB(event.target.value);
                    }}
                  />
                ) : (
                  <select value={yearB} onChange={(event) => setYearB(event.target.value)}>
                    {yearOptions.map((value) => <option key={value} value={value}>{value}年</option>)}
                  </select>
                )}
              </label>
            </div>

            {compare.isError ? (
              <ErrorState
                message={compare.error instanceof ApiError ? compare.error.message : '期间对比加载失败'}
                traceId={compare.error instanceof ApiError ? compare.error.traceId : undefined}
              />
            ) : compare.isLoading || !compare.data ? <Skeleton lines={4} /> : <ComparePanel data={compare.data} />}
          </div>
        ) : null}
      </section>

    </div>
  );
}
