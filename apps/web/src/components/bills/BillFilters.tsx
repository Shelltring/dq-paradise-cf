import type { BillListQuery, Category } from '@tuanzi/shared';

export function BillFilters({ query, categories, onChange }: {
  query: BillListQuery;
  categories: Category[];
  onChange: (query: BillListQuery) => void;
}) {
  const update = (
    field: 'startDate' | 'endDate' | 'kind' | 'categoryId',
    value: string | undefined,
  ) => {
    const next: BillListQuery = { ...query, page: 1 };
    if ('month' in next) delete next.month;
    if (value) Object.assign(next, { [field]: value });
    else delete next[field];
    onChange(next);
  };
  return (
    <section className="bill-filters" aria-label="账单筛选">
      <label>
        <span>开始日期</span>
        <input
          type="date"
          value={query.startDate ?? ''}
          max={query.endDate}
          onChange={(event) => update('startDate', event.target.value || undefined)}
        />
      </label>
      <label>
        <span>结束日期</span>
        <input
          type="date"
          value={query.endDate ?? ''}
          min={query.startDate}
          onChange={(event) => update('endDate', event.target.value || undefined)}
        />
      </label>
      <label>
        <span>方向</span>
        <select value={query.kind ?? 'expense'} onChange={(event) => update('kind', event.target.value || undefined)}>
          <option value="expense">支出</option>
          <option value="income">收入</option>
          <option value="">全部</option>
        </select>
      </label>
      <label>
        <span>类型</span>
        <select value={query.categoryId ?? ''} onChange={(event) => update('categoryId', event.target.value || undefined)}>
          <option value="">全部类型</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </label>
    </section>
  );
}
