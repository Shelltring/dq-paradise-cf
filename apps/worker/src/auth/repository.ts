import type { Database } from '@tuanzi/shared';

export interface AuthMembershipRow {
  user_id: string;
  ledger_id: string;
}

export interface AuthUserRow {
  user_id: string;
  nickname: string;
  legacy_id: string | null;
}

export function findIdentityMemberships(
  database: Database,
  provider: string,
  subject: string,
): Promise<AuthMembershipRow[]> {
  return database.all<AuthMembershipRow>(
    `SELECT users.id AS user_id, ledger_members.ledger_id
       FROM user_identities
       JOIN users ON users.id = user_identities.user_id AND users.disabled = 0
       JOIN ledger_members ON ledger_members.user_id = users.id
      WHERE user_identities.provider = ? AND user_identities.subject = ?
      ORDER BY ledger_members.ledger_id`,
    [provider, subject],
  );
}

export function findLegacyMemberships(
  database: Database,
  legacyId: string,
): Promise<AuthMembershipRow[]> {
  return database.all<AuthMembershipRow>(
    `SELECT users.id AS user_id, ledger_members.ledger_id
       FROM users
       JOIN ledger_members ON ledger_members.user_id = users.id
      WHERE users.legacy_id = ? AND users.disabled = 0
      ORDER BY ledger_members.ledger_id`,
    [legacyId],
  );
}

export function findUserMemberships(database: Database, userId: string): Promise<AuthMembershipRow[]> {
  return database.all<AuthMembershipRow>(
    `SELECT users.id AS user_id, ledger_members.ledger_id
       FROM users
       JOIN ledger_members ON ledger_members.user_id = users.id
      WHERE users.id = ? AND users.disabled = 0
      ORDER BY ledger_members.ledger_id`,
    [userId],
  );
}

export function findUserForAuth(database: Database, userId: string): Promise<AuthUserRow | null> {
  return database.get<AuthUserRow>(
    `SELECT id AS user_id, nickname, legacy_id
       FROM users
      WHERE id = ? AND disabled = 0`,
    [userId],
  );
}
