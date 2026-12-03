import { useEffect, useState } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import type { Bill, BillListQuery, CreateBillInput } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { BillDetail } from '../components/bills/BillDetail';
import { BillFilters } from '../components/bills/BillFilters';
import { BillForm } from '../components/bills/BillForm';
import { BillList } from '../components/bills/BillList';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { Toast } from '../components/ui/Toast';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useActiveCategories, useBillMutations, useBills } from '../features/bills/hooks';
import { formatMoney, lastDaysRange } from '../features/bills/format';

function errorText(error: unknown): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : '保存失败，请稍后重试';
}

export default function BillsPage() {
  const { user, loading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState<BillListQuery>(() => ({
    ...lastDaysRange(30, todayInShanghai()),
    kind: 'expense',
    page: 1,
    pageSize: 20,
  }));
  const [formOpen, setFormOpen] = useState(searchParams.get('new') === '1');
  const [editing, setEditing] = useState<Bill | null>(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const userId = user?.id ?? '';
  const bills = useBills(userId, query);
  const categories = useActiveCategories(userId);
  const mutations = useBillMutations(userId);
  const categoryList = categories.data ?? [];

  const resetMutations = () => {
    mutations.create.reset();
    mutations.update.reset();
    mutations.remove.reset();
  };

  const openCreate = () => {
    resetMutations();
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (bill: Bill) => {
    resetMutations();
    setSelected(null);
    setEditing(bill);
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      resetMutations();
      setEditing(null);
      setFormOpen(true);
    }
  }, [searchParams]);

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    if (searchParams.has('new')) setSearchParams({}, { replace: true });
  };

  const save = (input: CreateBillInput) => {
    const done = () => {
      closeForm();
      setToast(editing ? '账单已经更新' : '记下了这笔账');
    };
    if (editing) {
      mutations.update.mutate({ ...input, id: editing.id }, { onSuccess: done });
    } else {
      mutations.create.mutate(input, { onSuccess: done });
    }
  };

  const remove = (bill: Bill) => {
    mutations.remove.mutate(bill.id, {
      onSuccess: () => {
        setSelected(null);
        setToast('账单已删除');
      },
    });
  };

  if (loading) return <Skeleton lines={6} />;
  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;
  if (bills.isError) {
    return (
      <ErrorState
        message={errorText(bills.error) ?? '账单加载失败'}
        traceId={bills.error instanceof ApiError ? bills.error.traceId : undefined}
        onRetry={() => { void bills.refetch(); }}
      />
    );
  }

  const page = bills.data?.page ?? query.page ?? 1;
  const totalPages = Math.max(1, Math.ceil((bills.data?.total ?? 0) / (query.pageSize ?? 20)));

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <p className="section-heading__eyebrow">BILLS · 账单</p>
          <h1>每一笔，都是生活的小切片。</h1>
        </div>
        <div className="heading-actions">
          <NavLink className="button button--ghost" to="/categories">管理类型</NavLink>
          <Button type="button" onClick={openCreate}>记一笔</Button>
        </div>
      </header>
      <BillFilters query={query} categories={categoryList} onChange={setQuery} />
      {bills.data?.summary ? (
        <section className="bill-summary" aria-label="当前筛选统计">
          <span>共 <strong>{bills.data.summary.totalCount}</strong> 笔</span>
          {query.kind !== 'income' ? (
            <span>支出 <strong>{formatMoney(bills.data.summary.expenseCents)}</strong></span>
          ) : null}
          {query.kind !== 'expense' ? (
            <span>收入 <strong>{formatMoney(bills.data.summary.incomeCents)}</strong></span>
          ) : null}
        </section>
      ) : null}
      {bills.isLoading ? <Skeleton lines={5} /> : null}
      {!bills.isLoading && !bills.data?.items.length ? (
        <EmptyState
          title="这个月还没有账单"
          description="从一杯咖啡或一顿晚饭开始，记下第一笔。"
          action={<Button type="button" onClick={openCreate}>记下第一笔</Button>}
        />
      ) : null}
      {bills.data?.items.length ? (
        <BillList bills={bills.data.items} categories={categoryList} onSelect={setSelected} />
      ) : null}
      {(bills.data?.total ?? 0) > (query.pageSize ?? 20) ? (
        <nav className="pagination" aria-label="账单分页">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setQuery({ ...query, page: page - 1 })}>上一页</Button>
          <span>第 {page} / {totalPages} 页</span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setQuery({ ...query, page: page + 1 })}>下一页</Button>
        </nav>
      ) : null}
      <BillForm
        open={formOpen}
        bill={editing}
        categories={categoryList}
        busy={mutations.create.isPending || mutations.update.isPending}
        error={errorText(mutations.create.error ?? mutations.update.error)}
        onClose={closeForm}
        onSave={save}
      />
      <BillDetail
        open={Boolean(selected)}
        bill={selected}
        category={categoryList.find((category) => category.id === selected?.categoryId) ?? null}
        busy={mutations.remove.isPending}
        onClose={() => setSelected(null)}
        onEdit={openEdit}
        onDelete={remove}
      />
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
