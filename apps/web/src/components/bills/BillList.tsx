import type { Bill, Category } from '@tuanzi/shared';
import { formatMoney, formatShortDate } from '../../features/bills/format';

export function BillList({ bills, categories, onSelect }: {
  bills: Bill[];
  categories: Category[];
  onSelect: (bill: Bill) => void;
}) {
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  return (
    <ul className="bill-list">
      {bills.map((bill) => {
        const category = categoryMap.get(bill.categoryId);
        const label = bill.note || category?.name || '账单';
        return (
          <li key={bill.id}>
            <button
              type="button"
              className="bill-row"
              aria-label={`编辑账单：${label} ${formatMoney(bill.amountCents)}`}
              onDoubleClick={() => onSelect(bill)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onSelect(bill);
              }}
            >
              <span
                className="bill-row__dot"
                style={{ background: `var(--color-${category?.colorKey ?? 'slate'})` }}
                aria-hidden="true"
              />
              <span className="bill-row__main">
                <strong>{label}</strong>
                <small>{category?.name ?? '未分类'} · {formatShortDate(bill.occurredOn)} · {bill.creator.nickname}</small>
              </span>
              <span className={`bill-row__amount bill-row__amount--${bill.kind}`}>
                {bill.kind === 'income' ? '+' : '-'}{formatMoney(bill.amountCents)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
