import { useState } from 'react';
import type { BillKind, CategoryStat } from '@tuanzi/shared';
import { formatMoney } from '../../features/bills/format';
import { useCategoryBills } from '../../features/stats/hooks';
import { CategoryIcon } from '../categories/CategoryIcon';
import { Dialog } from '../ui/Dialog';
import { Skeleton } from '../ui/Skeleton';

const COLLAPSED_COUNT = 6;

export function CategoryRanking({ userId, data, kind, startDate, endDate, onRangeChange }: {
  userId: string;
  data: CategoryStat[];
  kind: BillKind;
  startDate: string;
  endDate: string;
  onRangeChange: (range: { startDate: string; endDate: string }) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<CategoryStat | null>(null);
  const [revealedNote, setRevealedNote] = useState<string | null>(null);
  const sorted = [...data].sort((a, b) => b.amountCents - a.amountCents);
  const visible = expanded ? sorted : sorted.slice(0, COLLAPSED_COUNT);
  const hiddenCount = Math.max(0, sorted.length - COLLAPSED_COUNT);
  const total = sorted.reduce((sum, item) => sum + item.amountCents, 0);
  const details = useCategoryBills(userId, {
    startDate,
    endDate,
    kind,
    categoryId: selected?.category.id ?? null,
  });
  return (
    <section className="stats-section category-ranking" aria-label="分类排行">
      <div className="section-heading">
        <div>
          <p className="section-heading__eyebrow">CATEGORY · 分类排行</p>
          <h2>{kind === 'expense' ? '钱花去了哪里' : '收入从哪里来'}</h2>
        </div>
        {data.length ? <small className="category-ranking__total">合计 {formatMoney(total)}</small> : null}
      </div>

      <div className="category-range" aria-label="分类统计区间">
        <label>
          <span>开始日期</span>
          <input
            type="date"
            value={startDate}
            max={endDate}
            onChange={(event) => {
              if (event.target.value) onRangeChange({ startDate: event.target.value, endDate });
            }}
          />
        </label>
        <label>
          <span>结束日期</span>
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={(event) => {
              if (event.target.value) onRangeChange({ startDate, endDate: event.target.value });
            }}
          />
        </label>
      </div>

      {sorted.length ? (
        <>
          <ol className="category-rank-list">
            {visible.map((item, index) => (
              <li key={item.category.id}>
                <button
                  type="button"
                  className="category-rank"
                  aria-label={`查看${item.category.name}明细`}
                  onClick={() => {
                    setRevealedNote(null);
                    setSelected(item);
                  }}
                >
                  <CategoryIcon iconKey={item.category.iconKey} colorKey={item.category.colorKey} />
                  <div className="category-rank__main">
                    <div className="category-rank__title">
                      <strong><span>{index + 1}</span>{item.category.name}</strong>
                      <b>{item.percentage}%</b>
                    </div>
                    <div className="category-rank__track" aria-hidden="true">
                      <span
                        style={{
                          width: `${Math.max(2, item.percentage)}%`,
                          background: `var(--color-${item.category.colorKey})`,
                        }}
                      />
                    </div>
                    <div className="category-rank__meta">
                      <span>{formatMoney(item.amountCents)}</span>
                      <small>{item.category.billCount} 笔</small>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ol>
          {hiddenCount ? (
            <button
              type="button"
              className="category-ranking__toggle"
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? '收起' : `展开其余 ${hiddenCount} 类`}
            </button>
          ) : null}
        </>
      ) : (
        <p className="muted-copy">这个区间还没有分类数据。</p>
      )}

      <Dialog
        open={Boolean(selected)}
        title={selected ? `${selected.category.name} · 记账明细` : '分类明细'}
        onClose={() => {
          setSelected(null);
          setRevealedNote(null);
        }}
      >
        <div className="category-detail">
          <p className="category-detail__meta">
            {startDate} 至 {endDate} · 按金额从高到低
          </p>
          {details.isLoading ? <Skeleton lines={4} /> : null}
          {details.isError ? <p className="muted-copy">明细加载失败，请稍后重试。</p> : null}
          {!details.isLoading && !details.isError && !details.data?.length ? (
            <p className="muted-copy">这个区间没有该分类的账单。</p>
          ) : null}
          {details.data?.length ? (
            <ul className="category-detail__list">
              {details.data.map((bill) => (
                <li className={revealedNote === bill.id ? 'is-revealed' : ''} key={bill.id}>
                  <time dateTime={bill.occurredOn}>{bill.occurredOn}</time>
                  {bill.note ? (
                    <button
                      type="button"
                      className="category-detail__note"
                      title={bill.note}
                      aria-expanded={revealedNote === bill.id}
                      onClick={() => setRevealedNote((current) => current === bill.id ? null : bill.id)}
                    >
                      {bill.note}
                    </button>
                  ) : <span className="category-detail__empty">-</span>}
                  <strong>{formatMoney(bill.amountCents)}</strong>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Dialog>
    </section>
  );
}
