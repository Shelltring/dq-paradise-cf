import type {
  Bill,
  BillKind,
  BillListQuery,
  BillListResult,
  Database,
  SqlValue,
  UserSummary,
} from '@tuanzi/shared';

interface BillRow {
  id: string;
  legacy_id: string | null;
  kind: BillKind;
  category_id: string;
  amount_cents: number;
  occurred_on: string;
  note: string | null;
  pay_channel: string | null;
  creator_id: string;
  creator_nickname: string;
  creator_legacy_id: string | null;
  created_at: string;
  updated_at: string;
}

interface BillInsertRow {
  id: string;
  ledgerId: string;
  creatorId: string;
  kind: BillKind;
  categoryId: string;
  amountCents: number;
  occurredOn: string;
  note: string | null;
  payChannel: string | null;
  createdAt: string;
}

interface BillUpdateRow {
  ledgerId: string;
  id: string;
  kind: BillKind;
  categoryId: string;
  amountCents: number;
  occurredOn: string;
  note: string | null;
  payChannel: string | null;
  updatedAt: string;
}

type BillUpdateResult =
  | { status: 'updated'; bill: Bill }
  | { status: 'conflict' }
  | { status: 'not_found' };

const billSelect = `
  SELECT bills.id,
         bills.legacy_id,
         bills.kind,
         bills.category_id,
         bills.amount_cents,
         bills.occurred_on,
         bills.note,
         bills.pay_channel,
         bills.created_at,
         bills.updated_at,
         users.id AS creator_id,
         users.nickname AS creator_nickname,
         users.legacy_id AS creator_legacy_id
    FROM bills
    JOIN users ON users.id = bills.creator_id`;

function mapBill(row: BillRow): Bill {
  const creator: UserSummary = {
    id: row.creator_id,
    nickname: row.creator_nickname,
    legacyId: row.creator_legacy_id,
  };
  return {
    id: row.id,
    legacyId: row.legacy_id,
    kind: row.kind,
    categoryId: row.category_id,
    amountCents: Number(row.amount_cents),
    occurredOn: row.occurred_on,
    note: row.note,
    payChannel: row.pay_channel,
    creator,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function lastDayOfMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = monthNumber === 2
    ? (leapYear ? 29 : 28)
    : ([4, 6, 9, 11].includes(monthNumber) ? 30 : 31);
  return `${month}-${String(days).padStart(2, '0')}`;
}

export class BillRepository {
  constructor(private readonly database: Database) {}

  async list(ledgerId: string, query: BillListQuery): Promise<BillListResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const filter = this.buildFilter(ledgerId, query);
    const totals = await this.database.get<{
      total_count: number;
      income_cents: number | null;
      expense_cents: number | null;
    }>(
      `SELECT COUNT(*) AS total_count,
              COALESCE(SUM(CASE WHEN kind = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
              COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents
         FROM bills WHERE ${filter.where}`,
      filter.params,
    );
    const rows = await this.database.all<BillRow>(
      `${billSelect} WHERE ${filter.where}
       ORDER BY bills.occurred_on DESC, bills.id DESC
       LIMIT ? OFFSET ?`,
      [...filter.params, pageSize, (page - 1) * pageSize],
    );
    const totalCount = Number(totals?.total_count ?? 0);
    return {
      items: rows.map(mapBill),
      total: totalCount,
      summary: {
        totalCount,
        incomeCents: Number(totals?.income_cents ?? 0),
        expenseCents: Number(totals?.expense_cents ?? 0),
      },
      page,
      pageSize,
    };
  }

  findById(ledgerId: string, id: string): Promise<Bill | null> {
    return this.database.get<BillRow>(
      `${billSelect} WHERE bills.ledger_id = ? AND bills.id = ?`,
      [ledgerId, id],
    ).then((row) => row ? mapBill(row) : null);
  }

  findCategory(ledgerId: string, id: string) {
    return this.database.get<{ kind: BillKind; is_active: number }>(
      'SELECT kind, is_active FROM categories WHERE ledger_id = ? AND id = ?',
      [ledgerId, id],
    );
  }

  async insert(row: BillInsertRow): Promise<Bill | null> {
    const result = await this.database.run(
      `INSERT INTO bills (id, ledger_id, creator_id, kind, category_id, amount_cents,
                          occurred_on, note, pay_channel, source, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?
       WHERE EXISTS (
         SELECT 1 FROM categories
         WHERE ledger_id = ? AND id = ? AND kind = ? AND is_active = 1
       )`,
      [row.id, row.ledgerId, row.creatorId, row.kind, row.categoryId, row.amountCents,
        row.occurredOn, row.note, row.payChannel, row.createdAt, row.createdAt,
        row.ledgerId, row.categoryId, row.kind],
    );
    return result.changes === 0 ? null : this.requireById(row.ledgerId, row.id);
  }

  async update(row: BillUpdateRow): Promise<BillUpdateResult> {
    const result = await this.database.run(
      `UPDATE bills SET kind = ?, category_id = ?, amount_cents = ?, occurred_on = ?,
                          note = ?, pay_channel = ?, updated_at = ?
       WHERE ledger_id = ? AND id = ?
         AND EXISTS (
           SELECT 1 FROM categories
           WHERE ledger_id = ? AND id = ? AND kind = ? AND is_active = 1
         )`,
      [row.kind, row.categoryId, row.amountCents, row.occurredOn, row.note, row.payChannel,
        row.updatedAt, row.ledgerId, row.id, row.ledgerId, row.categoryId, row.kind],
    );
    if (result.changes > 0) {
      const bill = await this.findById(row.ledgerId, row.id);
      return bill ? { status: 'updated', bill } : { status: 'not_found' };
    }
    const existing = await this.findById(row.ledgerId, row.id);
    return existing ? { status: 'conflict' } : { status: 'not_found' };
  }

  async remove(ledgerId: string, id: string): Promise<boolean> {
    const result = await this.database.run(
      'DELETE FROM bills WHERE ledger_id = ? AND id = ?',
      [ledgerId, id],
    );
    return result.changes > 0;
  }

  private buildFilter(ledgerId: string, query: BillListQuery): { where: string; params: SqlValue[] } {
    const conditions = ['bills.ledger_id = ?'];
    const params: SqlValue[] = [ledgerId];
    if (query.month) {
      conditions.push('bills.occurred_on >= ?', 'bills.occurred_on <= ?');
      params.push(`${query.month}-01`, lastDayOfMonth(query.month));
    }
    if (query.startDate && query.endDate) {
      conditions.push('bills.occurred_on >= ?', 'bills.occurred_on <= ?');
      params.push(query.startDate, query.endDate);
    }
    if (query.kind) {
      conditions.push('bills.kind = ?');
      params.push(query.kind);
    }
    if (query.categoryId) {
      conditions.push('bills.category_id = ?');
      params.push(query.categoryId);
    }
    if (query.creatorId) {
      conditions.push('bills.creator_id = ?');
      params.push(query.creatorId);
    }
    if (query.note) {
      const escaped = query.note.replace(/[\\%_]/g, '\\$&');
      conditions.push("bills.note LIKE ? ESCAPE '\\'");
      params.push(`%${escaped}%`);
    }
    return { where: conditions.join(' AND '), params };
  }

  private async requireById(ledgerId: string, id: string): Promise<Bill> {
    const bill = await this.findById(ledgerId, id);
    if (!bill) throw new Error('Bill write did not persist');
    return bill;
  }
}
