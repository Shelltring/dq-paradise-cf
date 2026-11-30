CREATE INDEX IF NOT EXISTS idx_bills_ledger_date ON bills(ledger_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_bills_ledger_kind_date ON bills(ledger_id, kind, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_bills_ledger_category_date ON bills(ledger_id, category_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_bills_ledger_creator_date ON bills(ledger_id, creator_id, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_bills_legacy_id ON bills(legacy_id);
CREATE INDEX IF NOT EXISTS idx_categories_ledger_kind_active_sort ON categories(ledger_id, kind, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_ledger_members_user_ledger ON ledger_members(user_id, ledger_id);
CREATE INDEX IF NOT EXISTS idx_migration_runs_source_status ON migration_runs(source_sha256, status);
