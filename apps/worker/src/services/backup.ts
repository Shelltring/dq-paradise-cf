import type { BackupPayload, Database, Principal } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import { BackupRepository } from '../repositories/backup';

function ledgerIdFor(principal: Principal): string {
  const ledgerId = principal.ledgerIds[0];
  if (!ledgerId) throw new HttpError('FORBIDDEN', '当前用户不属于任何账本');
  return ledgerId;
}

export class BackupService {
  private readonly repository: BackupRepository;

  constructor(database: Database) {
    this.repository = new BackupRepository(database);
  }

  async export(principal: Principal): Promise<BackupPayload> {
    const data = await this.repository.read(ledgerIdFor(principal));
    if (!data.ledger) throw new HttpError('NOT_FOUND', '账本不存在');
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      ledger: data.ledger,
      members: data.members,
      categories: data.categories,
      bills: data.bills,
      identities: data.identities,
    };
  }
}
