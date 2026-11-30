import type { BillListQuery, Category, UserSummary } from '@tuanzi/shared';

export function BillFilters({ query, categories, creators, onChange }: {
  query: BillListQuery;
  categories: Category[];
  creators: UserSummary[];
  onChange: (query: BillListQuery) => void;
}) {
  const update = (field: 'month' | 'kind' | 'categoryId' | 'creatorId', value: string | undefined) => {
    const next: BillListQuery = { ...query, page: 1 };
    if (value) Object.assign(next, { [field]: value });
    else delete next[field];
    onChange(next);
  };
  return (
    <section className="bill-filters" aria-label="账单筛选">
      <label>
        <span>月份</span>
        <input type="month" value={query.month ?? ''} onChange={(event) => update('month', event.target.value || undefined)} />
      </label>
      <label>
        <span>方向</span>
        <select value={query.kind ?? ''} onChange={(event) => update('kind', event.target.value || undefined)}>
          <option value="">全部</option>
          <option value="expense">支出</option>
          <option value="income">收入</option>
        </select>
      </label>
      <label>
        <span>类型</span>
        <select value={query.categoryId ?? ''} onChange={(event) => update('categoryId', event.target.value || undefined)}>
          <option value="">全部类型</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </label>
      <label>
        <span>记账人</span>
        <select value={query.creatorId ?? ''} onChange={(event) => update('creatorId', event.target.value || undefined)}>
          <option value="">两个人</option>
          {creators.map((creator) => <option key={creator.id} value={creator.id}>{creator.nickname}</option>)}
        </select>
      </label>
    </section>
  );
}
