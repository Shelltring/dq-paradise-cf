import type {
  BackupBill,
  BackupCategory,
  BackupIdentity,
  BackupLedger,
  BackupMember,
  Database,
} from '@tuanzi/shared';

interface BackupData {
  ledger: BackupLedger | null;
  members: BackupMember[];
  categories: BackupCategory[];
  bills: BackupBill[];
  identities: BackupIdentity[];
}

export class BackupRepository {
  constructor(private readonly database: Database) {}

  async read(ledgerId: string): Promise<BackupData> {
    const [ledger, members, categories, bills, identities] = await Promise.all([
      this.database.get<BackupLedger>(
        'SELECT id, name, created_at FROM ledgers WHERE id = ?',
        [ledgerId],
      ),
      this.database.all<BackupMember>(
        `SELECT users.id AS user_id,
                users.legacy_id,
                users.nickname,
                users.disabled,
                users.created_at AS user_created_at,
                users.updated_at AS user_updated_at,
                ledger_members.role,
                ledger_members.created_at AS member_created_at
           FROM ledger_members
           JOIN users ON users.id = ledger_members.user_id
          WHERE ledger_members.ledger_id = ?
          ORDER BY users.id`,
        [ledgerId],
      ),
      this.database.all<BackupCategory>(
        `SELECT id, legacy_id, ledger_id, kind, name, name_key, color_key, icon_key,
                sort_order, is_active, is_system, created_at, updated_at
           FROM categories
          WHERE ledger_id = ?
          ORDER BY sort_order, name, id`,
        [ledgerId],
      ),
      this.database.all<BackupBill>(
        `SELECT id, legacy_id, ledger_id, creator_id, kind, category_id, amount_cents,
                occurred_on, note, pay_channel, source, created_at, updated_at
           FROM bills
          WHERE ledger_id = ?
          ORDER BY occurred_on, id`,
        [ledgerId],
      ),
      this.database.all<BackupIdentity>(
        `SELECT user_identities.provider,
                user_identities.subject,
                user_identities.user_id
           FROM user_identities
           JOIN ledger_members ON ledger_members.user_id = user_identities.user_id
          WHERE ledger_members.ledger_id = ?
          ORDER BY user_identities.provider, user_identities.subject`,
        [ledgerId],
      ),
    ]);
    return {
      ledger: ledger ? { ...ledger } : null,
      members: members.map((row) => ({ ...row, disabled: Number(row.disabled) })),
      categories: categories.map((row) => ({
        ...row,
        sort_order: Number(row.sort_order),
        is_active: Number(row.is_active),
        is_system: Number(row.is_system),
      })),
      bills: bills.map((row) => ({ ...row, amount_cents: Number(row.amount_cents) })),
      identities: identities.map((row) => ({ ...row })),
    };
  }
}
