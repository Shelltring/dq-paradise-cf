import { useMemo, useState } from 'react';
import type { BillKind, Category, CategoryInput } from '@tuanzi/shared';
import { CategoryCard } from '../components/categories/CategoryCard';
import { CategoryForm } from '../components/categories/CategoryForm';
import { DeleteCategoryDialog } from '../components/categories/DeleteCategoryDialog';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';
import { Toast } from '../components/ui/Toast';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCategories, useCategoryMutations } from '../features/categories/hooks';

function errorText(error: unknown): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : '操作失败，请稍后重试';
}

export default function CategoriesPage() {
  const { user, loading } = useAuth();
  const userId = user?.id ?? '';
  const categories = useCategories(userId);
  const mutations = useCategoryMutations(userId);
  const [formKind, setFormKind] = useState<BillKind>('expense');
  const [editing, setEditing] = useState<Category | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const grouped = useMemo(() => ({
    expense: (categories.data ?? []).filter((category) => category.kind === 'expense'),
    income: (categories.data ?? []).filter((category) => category.kind === 'income'),
  }), [categories.data]);

  const openCreate = (kind: BillKind) => {
    mutations.create.reset();
    mutations.update.reset();
    setFormKind(kind);
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (category: Category) => {
    mutations.update.reset();
    setFormKind(category.kind);
    setEditing(category);
    setFormOpen(true);
  };

  const save = (input: CategoryInput) => {
    const done = () => {
      setFormOpen(false);
      setEditing(null);
      setToast(editing ? '类型已更新' : '类型已创建');
    };
    if (editing) mutations.update.mutate({ ...input, id: editing.id }, { onSuccess: done });
    else mutations.create.mutate(input, { onSuccess: done });
  };

  const toggle = (category: Category) => {
    mutations.setActive.mutate(
      { id: category.id, isActive: !category.isActive },
      { onSuccess: () => setToast(category.isActive ? '类型已停用' : '类型已启用') },
    );
  };

  const confirmDelete = (category: Category) => {
    mutations.remove.mutate(category.id, {
      onSuccess: (result) => {
        setDeleting(null);
        setToast(result.movedBillCount ? `类型已删除，${result.movedBillCount} 笔账单已归入其他` : '类型已删除');
      },
    });
  };

  if (loading) return <Skeleton lines={6} />;
  if (!user) return <ErrorState message="登录状态不可用，请刷新页面或重新登录。" />;
  if (categories.isError) {
    return (
      <ErrorState
        message={errorText(categories.error) ?? '类型加载失败'}
        traceId={categories.error instanceof ApiError ? categories.error.traceId : undefined}
        onRetry={() => { void categories.refetch(); }}
      />
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <div>
          <p className="section-heading__eyebrow">CATEGORIES · 类型</p>
          <h1>给每一笔生活，找一个舒服的位置。</h1>
        </div>
      </header>
      {(['expense', 'income'] as const).map((kind) => (
        <section className="category-section" key={kind}>
          <div className="section-heading">
            <div>
              <p className="section-heading__eyebrow">{kind === 'expense' ? '支出' : '收入'}</p>
              <h2>{kind === 'expense' ? '花出去的日子' : '收回来的日子'}</h2>
            </div>
            <Button type="button" onClick={() => openCreate(kind)}>新增类型</Button>
          </div>
          {categories.isLoading ? <Skeleton lines={2} /> : (
            <div className="category-grid">
              {grouped[kind].map((category) => (
                <CategoryCard
                  key={category.id}
                  category={category}
                  onEdit={openEdit}
                  onToggle={toggle}
                  onDelete={setDeleting}
                />
              ))}
            </div>
          )}
        </section>
      ))}
      <CategoryForm
        open={formOpen}
        kind={formKind}
        category={editing}
        busy={mutations.create.isPending || mutations.update.isPending}
        error={errorText(mutations.create.error ?? mutations.update.error)}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSave={save}
      />
      <DeleteCategoryDialog
        category={deleting}
        busy={mutations.remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
