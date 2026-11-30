import type { ExecutionContext as WorkerExecutionContext } from '@cloudflare/workers-types';
import type { Database } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import type { AuthProvider } from './provider';
import { findIdentityMemberships } from './repository';
import { principalFromMemberships } from './service';

const ACCESS_PROVIDER = 'cloudflare-access';

export function createAccessAuth(database: Database): AuthProvider {
  return {
    async authenticate(c) {
      const executionCtx = c.executionCtx as unknown as WorkerExecutionContext;
      const identity = await executionCtx.access?.getIdentity();
      if (!identity) throw new HttpError('UNAUTHORIZED');

      const email = identity.email?.trim().toLowerCase();
      if (!email) throw new HttpError('FORBIDDEN', 'Access 身份缺少可用邮箱');

      const memberships = await findIdentityMemberships(database, ACCESS_PROVIDER, email);
      return principalFromMemberships(memberships, `${ACCESS_PROVIDER}:${email}`);
    },
    getLogoutUrl() {
      return '/cdn-cgi/access/logout';
    },
  };
}
