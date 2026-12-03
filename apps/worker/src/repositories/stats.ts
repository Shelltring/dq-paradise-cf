import type {
  BillKind,
  Category,
  Database,
  DateRange,
  SqlValue,
} from '@tuanzi/shared';

interface TrendRow {
  bucket: string;
  income_cents: number | null;
  expense_cents: number | null;
}

interface TotalsRow {
  income_cents: number | null;
  expense_cents: number | null;
}

interface CategoryAggregateRow {
  id: string;
  legacy_id: string | null;
  kind: BillKind;
  name: string;
  color_key: string;
  icon_key: string;
  sort_order: number;
  is_active: number;
  is_system: number;
  bill_count: number;
  amount_cents: number;
}

interface CategoryCompareRow extends CategoryAggregateRow {
  a_cents: number;
  b_cents: number;
}

interface CategoryBillRow {
  id: string;
  occurred_on: string;
  amount_cents: number;
  note: string | null;
}

const categoryColumns = `
  categories.id,
  categories.legacy_id,
  categories.kind,
  categories.name,
  categories.color_key,
  categories.icon_key,
  categories.sort_order,
  categories.is_active,
  categories.is_system`;

function mapCategory(row: CategoryAggregateRow): Category {
  return {
    id: row.id,
    legacyId: row.legacy_id,
    kind: row.kind,
    name: row.name,
    colorKey: row.color_key,
    iconKey: row.icon_key,
    sortOrder: Number(row.sort_order),
    isActive: row.is_active === 1,
    isSystem: row.is_system === 1,
    billCount: Number(row.bill_count),
  };
}

export class StatsRepository {
  constructor(private readonly database: Database) {}

  trend(
    ledgerId: string,
    query: { startDate: string; endDate: string; kind?: BillKind; bucketLength: number },
  ): Promise<TrendRow[]> {
    const conditions = ['ledger_id = ?', 'occurred_on >= ?', 'occurred_on <= ?'];
    const params: SqlValue[] = [ledgerId, query.startDate, query.endDate];
    if (query.kind) {
      conditions.push('kind = ?');
      params.push(query.kind);
    }
    return this.database.all<TrendRow>(
      `SELECT substr(occurred_on, 1, ?) AS bucket,
              SUM(CASE WHEN kind = 'income' THEN amount_cents ELSE 0 END) AS income_cents,
              SUM(CASE WHEN kind = 'expense' THEN amount_cents ELSE 0 END) AS expense_cents
       FROM bills
       WHERE ${conditions.join(' AND ')}
       GROUP BY bucket
       ORDER BY bucket`,
      [query.bucketLength, ...params],
    );
  }

  async categoryStats(
    ledgerId: string,
    range: DateRange,
    kind: BillKind,
  ): Promise<Array<{ category: Category; amountCents: number }>> {
    const rows = await this.database.all<CategoryAggregateRow>(
      `SELECT ${categoryColumns},
              COUNT(bills.id) AS bill_count,
              COALESCE(SUM(bills.amount_cents), 0) AS amount_cents
       FROM categories
       LEFT JOIN bills ON bills.ledger_id = categories.ledger_id
         AND bills.category_id = categories.id
         AND bills.kind = categories.kind
         AND bills.occurred_on >= ?
         AND bills.occurred_on <= ?
       WHERE categories.ledger_id = ? AND categories.kind = ?
       GROUP BY categories.id
       HAVING amount_cents > 0
       ORDER BY amount_cents DESC, categories.sort_order, categories.id`,
      [range.start, range.end, ledgerId, kind],
    );
    return rows.map((row) => ({ category: mapCategory(row), amountCents: Number(row.amount_cents) }));
  }

  categoryBills(
    ledgerId: string,
    range: DateRange,
    kind: BillKind,
    categoryId: string,
  ): Promise<CategoryBillRow[]> {
    return this.database.all<CategoryBillRow>(
      `SELECT id, occurred_on, amount_cents, note
         FROM bills
        WHERE ledger_id = ?
          AND category_id = ?
          AND kind = ?
          AND occurred_on >= ?
          AND occurred_on <= ?
        ORDER BY amount_cents DESC, occurred_on DESC, created_at DESC`,
      [ledgerId, categoryId, kind, range.start, range.end],
    );
  }

  totalsForRange(ledgerId: string, range: DateRange): Promise<TotalsRow | null> {
    return this.database.get<TotalsRow>(
      `SELECT SUM(CASE WHEN kind = 'income' THEN amount_cents ELSE 0 END) AS income_cents,
              SUM(CASE WHEN kind = 'expense' THEN amount_cents ELSE 0 END) AS expense_cents
       FROM bills
       WHERE ledger_id = ? AND occurred_on >= ? AND occurred_on <= ?`,
      [ledgerId, range.start, range.end],
    );
  }

  async compareCategories(
    ledgerId: string,
    kind: BillKind,
    ranges: { a: DateRange; b: DateRange },
  ): Promise<Array<{ category: Category; aCents: number; bCents: number }>> {
    const rows = await this.database.all<CategoryCompareRow>(
      `SELECT ${categoryColumns},
              COUNT(bills.id) AS bill_count,
              COALESCE(SUM(CASE WHEN bills.occurred_on BETWEEN ? AND ?
                             THEN bills.amount_cents ELSE 0 END), 0) AS a_cents,
              COALESCE(SUM(CASE WHEN bills.occurred_on BETWEEN ? AND ?
                             THEN bills.amount_cents ELSE 0 END), 0) AS b_cents
       FROM categories
       LEFT JOIN bills ON bills.ledger_id = categories.ledger_id
         AND bills.category_id = categories.id
         AND bills.kind = categories.kind
         AND (bills.occurred_on BETWEEN ? AND ? OR bills.occurred_on BETWEEN ? AND ?)
       WHERE categories.ledger_id = ? AND categories.kind = ?
       GROUP BY categories.id
       HAVING a_cents > 0 OR b_cents > 0
       ORDER BY ABS(a_cents - b_cents) DESC, categories.sort_order, categories.id`,
      [ranges.a.start, ranges.a.end, ranges.b.start, ranges.b.end,
        ranges.a.start, ranges.a.end, ranges.b.start, ranges.b.end, ledgerId, kind],
    );
    return rows.map((row) => ({
      category: mapCategory(row),
      aCents: Number(row.a_cents),
      bCents: Number(row.b_cents),
    }));
  }
}
