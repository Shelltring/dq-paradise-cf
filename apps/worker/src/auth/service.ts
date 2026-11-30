import type { AuthMe, Database, Principal } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import type { AuthMembershipRow } from './repository';
import { findUserForAuth } from './repository';

export function principalFromMemberships(
  rows: AuthMembershipRow[],
  identityId: string,
): Principal {
  const userId = rows[0]?.user_id;
  if (!userId) throw new HttpError('FORBIDDEN', '当前身份尚未绑定账本成员');

  return {
    userId,
    identityId,
    ledgerIds: [...new Set(rows.map((row) => row.ledger_id))],
  };
}

export class AuthService {
  constructor(private readonly database: Database) {}

  async me(principal: Principal): Promise<AuthMe> {
    const user = await findUserForAuth(this.database, principal.userId);
    if (!user) throw new HttpError('FORBIDDEN', '当前用户已被停用');

    return {
      user: {
        id: user.user_id,
        nickname: user.nickname,
        legacyId: user.legacy_id,
      },
      ledgerIds: principal.ledgerIds,
    };
  }
}
