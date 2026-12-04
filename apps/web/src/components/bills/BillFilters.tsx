import { useState } from 'react';
import type { BillListQuery, Category } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { lastDaysRange, thisYearRange } from '../../features/bills/format';

export function BillFilters({ query, categories, onChange }: {
  query: BillListQuery;
  categories: Category[];
  onChange: (query: BillListQuery) => void;
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const update = (
    field: 'startDate' | 'endDate' | 'kind' | 'categoryId' | 'note',
    value: string | undefined,
  ) => {
    const next: BillListQuery = { ...query, page: 1 };
    if ('month' in next) delete next.month;
    if (value) Object.assign(next, { [field]: value });
    else delete next[field];
    onChange(next);
  };
  const today = todayInShanghai();
  const setRange = (range: { startDate: string; endDate: string }) => {
    const next: BillListQuery = { ...query, page: 1, ...range };
    if ('month' in next) delete next.month;
    onChange(next);
  };
  const presets = [
    { label: '最近一月', range: lastDaysRange(30, today) },
    { label: '今年以来', range: thisYearRange(today) },
    { label: '最近一年', range: lastDaysRange(365, today) },
  ];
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
      <div className="bill-filter-tools">
        <div className="bill-filter-shortcuts" role="group" aria-label="快捷日期">
          <span>快捷</span>
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={query.startDate === preset.range.startDate && query.endDate === preset.range.endDate}
              onClick={() => setRange(preset.range)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="bill-filter-toggle"
          aria-expanded={advancedOpen}
          aria-controls="bill-advanced-filters"
          onClick={() => setAdvancedOpen((current) => !current)}
        >
          {advancedOpen ? '收起筛选' : '更多筛选'}
          <span aria-hidden="true">{advancedOpen ? '⌃' : '⌄'}</span>
        </button>
      </div>
      {advancedOpen ? (
        <div className="bill-filter-advanced" id="bill-advanced-filters">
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
          <label className="bill-filter-note">
            <span>备注关键词</span>
            <input
              type="text"
              placeholder="输入备注关键词，模糊匹配"
              value={query.note ?? ''}
              onChange={(event) => update('note', event.target.value || undefined)}
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}
