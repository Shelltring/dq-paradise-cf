import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { todayInShanghai } from '@tuanzi/shared';
import { BillList } from '../components/bills/BillList';
import { TrendChart } from '../components/charts/TrendChart';
import { DailyAlmanac } from '../components/dashboard/DailyAlmanac';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { useActiveCategories } from '../features/bills/hooks';
import { formatMoney } from '../features/bills/format';
import { useDashboard } from '../features/dashboard/hooks';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

function shiftMonth(month: string, delta: number): string {
  const safeMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? month
    : todayInShanghai().slice(0, 7);
  const date = new Date(`${safeMonth}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [month, setMonth] = useState(todayInShanghai().slice(0, 7));
  const userId = user?.id ?? '';
  const dashboard = useDashboard(userId, month);
  const categories = useActiveCategories(userId);

  if (loading) return <Skeleton lines={6} />;
  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;
  if (dashboard.isError) {
    return (
      <ErrorState
        message={dashboard.error instanceof ApiError ? dashboard.error.message : '概览加载失败'}
        traceId={dashboard.error instanceof ApiError ? dashboard.error.traceId : undefined}
        onRetry={() => { void dashboard.refetch(); }}
      />
    );
  }

  const data = dashboard.data;
  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <p className="section-heading__eyebrow">OVERVIEW · 概览</p>
          <h1>{user.nickname}，今天也把日子记成团子。</h1>
        </div>
        <div className="month-switcher">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">‹</button>
          <input
            aria-label="概览月份"
            type="month"
            value={month}
            onChange={(event) => setMonth(
              /^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)
                ? event.target.value
                : todayInShanghai().slice(0, 7),
            )}
          />
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">›</button>
        </div>
      </header>

      {dashboard.isLoading || !data ? <Skeleton lines={4} /> : (
        <>
          <section className="metric-grid" aria-label="本月收支">
            <article className="metric-card metric-card--income">
              <span>本月收入</span>
              <strong>{formatMoney(data.incomeCents)}</strong>
              <small>稳稳接住每一份收获</small>
            </article>
            <article className="metric-card metric-card--expense">
              <span>本月支出</span>
              <strong>{formatMoney(data.expenseCents)}</strong>
              <small>认真生活的证据</small>
            </article>
            <article className="metric-card metric-card--balance">
              <span>本月结余</span>
              <strong>{formatMoney(data.balanceCents)}</strong>
              <small>留给未来的小余量</small>
            </article>
          </section>
          <TrendChart points={data.trend} />
          <DailyAlmanac />
          <section>
            <div className="section-heading">
              <div>
                <p className="section-heading__eyebrow">最近</p>
                <h2>刚刚记下的生活</h2>
              </div>
            </div>
            {data.recentBills.length ? (
              <BillList
                bills={data.recentBills}
                categories={categories.data ?? []}
                onSelect={() => navigate('/bills')}
              />
            ) : (
              <EmptyState
                title="账本还很安静"
                description="记下第一笔后，最近的生活会出现在这里。"
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
