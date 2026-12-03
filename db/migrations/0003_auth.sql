CREATE TABLE IF NOT EXISTS auth_login_attempts (
  bucket TEXT NOT NULL PRIMARY KEY,
  failures INTEGER NOT NULL CHECK (failures >= 0),
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_expires ON auth_login_attempts(expires_at);
