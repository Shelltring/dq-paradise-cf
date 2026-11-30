import type {
  BillKind,
  Category,
  Database,
  SqlStatement,
  SqlValue,
} from '@tuanzi/shared';

interface CategoryRow {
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
}

interface CategoryInsertRow {
  id: string;
  ledgerId: string;
  kind: BillKind;
  name: string;
  nameKey: string;
  colorKey: string;
  iconKey: string;
  sortOrder: number;
  createdAt: string;
}

interface CategoryUpdateRow {
  ledgerId: string;
  id: string;
  kind: BillKind;
  name: string;
  nameKey: string;
  colorKey: string;
  iconKey: string;
  sortOrder: number;
  updatedAt: string;
}

type CategoryUpdateResult =
  | { status: 'updated'; category: Category }
  | { status: 'conflict' }
  | { status: 'not_found' };

const categorySelect = `
  SELECT categories.id,
         categories.legacy_id,
         categories.kind,
         categories.name,
         categories.color_key,
         categories.icon_key,
         categories.sort_order,
         categories.is_active,
         categories.is_system,
         (SELECT COUNT(*) FROM bills
           WHERE bills.ledger_id = categories.ledger_id
             AND bills.category_id = categories.id) AS bill_count
    FROM categories`;

function mapCategory(row: CategoryRow): Category {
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

export class CategoryRepository {
  constructor(private readonly database: Database) {}

  list(ledgerId: string, kind?: BillKind, includeInactive = false): Promise<Category[]> {
    const conditions = ['categories.ledger_id = ?'];
    const params: SqlValue[] = [ledgerId];
    if (kind) {
      conditions.push('categories.kind = ?');
      params.push(kind);
    }
    if (!includeInactive) conditions.push('categories.is_active = 1');

    return this.database.all<CategoryRow>(
      `${categorySelect} WHERE ${conditions.join(' AND ')}
       ORDER BY categories.sort_order, categories.name, categories.id`,
      params,
    ).then((rows) => rows.map(mapCategory));
  }

  findById(ledgerId: string, id: string): Promise<Category | null> {
    return this.database.get<CategoryRow>(
      `${categorySelect} WHERE categories.ledger_id = ? AND categories.id = ?`,
      [ledgerId, id],
    ).then((row) => row ? mapCategory(row) : null);
  }

  findByNameKey(
    ledgerId: string,
    kind: BillKind,
    nameKey: string,
    excludeId?: string,
  ): Promise<Category | null> {
    const params: SqlValue[] = [ledgerId, kind, nameKey];
    let condition = '';
    if (excludeId) {
      condition = ' AND categories.id <> ?';
      params.push(excludeId);
    }
    return this.database.get<CategoryRow>(
      `${categorySelect} WHERE categories.ledger_id = ? AND categories.kind = ?
       AND categories.name_key = ?${condition}`,
      params,
    ).then((row) => row ? mapCategory(row) : null);
  }

  findOther(ledgerId: string, kind: BillKind): Promise<Category | null> {
    return this.database.get<CategoryRow>(
      `${categorySelect} WHERE categories.ledger_id = ? AND categories.kind = ?
       AND categories.is_system = 1`,
      [ledgerId, kind],
    ).then((row) => row ? mapCategory(row) : null);
  }

  async nextSortOrder(ledgerId: string, kind: BillKind): Promise<number> {
    const result = await this.database.get<{ value: number }>(
      `SELECT COALESCE(MAX(sort_order), -1) AS value FROM categories
       WHERE ledger_id = ? AND kind = ? AND is_system = 0`,
      [ledgerId, kind],
    );
    return Math.min(Number(result?.value ?? -1) + 1, 9999);
  }

  async insert(row: CategoryInsertRow): Promise<Category | null> {
    const result = await this.database.run(
      `INSERT INTO categories (id, ledger_id, kind, name, name_key, color_key, icon_key,
                              sort_order, is_active, is_system, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
       ON CONFLICT (ledger_id, kind, name_key) DO NOTHING`,
      [row.id, row.ledgerId, row.kind, row.name, row.nameKey, row.colorKey,
        row.iconKey, row.sortOrder, row.createdAt, row.createdAt],
    );
    return result.changes === 0 ? null : this.requireById(row.ledgerId, row.id);
  }

  async update(row: CategoryUpdateRow): Promise<CategoryUpdateResult> {
    const result = await this.database.run(
      `UPDATE categories SET name = ?, name_key = ?, color_key = ?, icon_key = ?,
                             sort_order = ?, updated_at = ?
       WHERE ledger_id = ? AND id = ?
         AND NOT EXISTS (
           SELECT 1 FROM categories AS duplicate
           WHERE duplicate.ledger_id = ?
             AND duplicate.kind = ?
             AND duplicate.name_key = ?
             AND duplicate.id <> ?
         )`,
      [row.name, row.nameKey, row.colorKey, row.iconKey, row.sortOrder,
        row.updatedAt, row.ledgerId, row.id, row.ledgerId, row.kind, row.nameKey, row.id],
    );
    if (result.changes > 0) {
      const category = await this.findById(row.ledgerId, row.id);
      return category ? { status: 'updated', category } : { status: 'not_found' };
    }

    const existing = await this.findById(row.ledgerId, row.id);
    return existing ? { status: 'conflict' } : { status: 'not_found' };
  }

  async setActive(
    ledgerId: string,
    id: string,
    isActive: boolean,
    updatedAt: string,
  ): Promise<Category | null> {
    const result = await this.database.run(
      'UPDATE categories SET is_active = ?, updated_at = ? WHERE ledger_id = ? AND id = ?',
      [isActive ? 1 : 0, updatedAt, ledgerId, id],
    );
    return result.changes === 0 ? null : this.findById(ledgerId, id);
  }

  removeStatements(ledgerId: string, categoryId: string, otherId: string, updatedAt: string): SqlStatement[] {
    return [
      {
        sql: `UPDATE bills SET category_id = ?, updated_at = ?
              WHERE ledger_id = ? AND category_id = ?`,
        params: [otherId, updatedAt, ledgerId, categoryId],
      },
      {
        sql: 'DELETE FROM categories WHERE ledger_id = ? AND id = ?',
        params: [ledgerId, categoryId],
      },
    ];
  }

  private async requireById(ledgerId: string, id: string): Promise<Category> {
    const category = await this.findById(ledgerId, id);
    if (!category) throw new Error('Category write did not persist');
    return category;
  }
}
