CREATE TABLE IF NOT EXISTS ledgers (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT NOT NULL PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  nickname TEXT NOT NULL CHECK (length(nickname) BETWEEN 1 AND 32),
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);

CREATE TABLE IF NOT EXISTS ledger_members (
  ledger_id TEXT NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (ledger_id, user_id)
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT NOT NULL PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  ledger_id TEXT NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 32),
  name_key TEXT NOT NULL CHECK (length(name_key) BETWEEN 1 AND 32),
  color_key TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 9999),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (ledger_id, kind, name_key),
  UNIQUE (ledger_id, kind, id)
);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT NOT NULL PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  ledger_id TEXT NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  category_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
  occurred_on TEXT NOT NULL CHECK (
    occurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    AND date(occurred_on) IS NOT NULL
    AND date(occurred_on) = occurred_on
  ),
  note TEXT CHECK (note IS NULL OR length(note) <= 255),
  pay_channel TEXT CHECK (pay_channel IS NULL OR length(pay_channel) <= 10),
  source TEXT NOT NULL CHECK (source IN ('manual', 'migration')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (ledger_id, creator_id) REFERENCES ledger_members(ledger_id, user_id),
  FOREIGN KEY (ledger_id, kind, category_id) REFERENCES categories(ledger_id, kind, id)
);

CREATE TABLE IF NOT EXISTS migration_runs (
  id TEXT NOT NULL PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  report_json TEXT NOT NULL DEFAULT '{}'
);

INSERT OR IGNORE INTO ledgers (id, name, created_at)
VALUES ('00000000-0000-4000-8000-000000000001', '团子记账', '2026-11-26T00:00:00.000Z');

INSERT OR IGNORE INTO categories (
  id, ledger_id, kind, name, name_key, color_key, icon_key, sort_order, is_active, is_system, created_at, updated_at
) VALUES
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'expense', '其他', '其他', 'slate', 'more', 9999, 1, 1, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z'),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'income', '其他', '其他', 'slate', 'more', 9999, 1, 1, '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z');
