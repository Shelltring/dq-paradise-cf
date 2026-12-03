import type { Database, Principal } from '@tuanzi/shared';
import type { WorkerEnv } from '../env';
import { HttpError } from '../http/errors';
import type { AuthProvider } from './provider';
import { findUserMemberships } from './repository';
import { principalFromMemberships } from './service';
import { parseCookie, SESSION_COOKIE, verifySessionToken } from './session';

export function createPasswordAuth(database: Database, env: WorkerEnv): AuthProvider {
  return {
    async authenticate(c): Promise<Principal> {
      const secret = env.SESSION_SECRET;
      if (!secret) throw new HttpError('UNAUTHORIZED');
      const cookie = parseCookie(c.req.header('Cookie') ?? '', SESSION_COOKIE);
      if (!cookie) throw new HttpError('UNAUTHORIZED');
      const payload = await verifySessionToken(cookie, secret);
      if (!payload) throw new HttpError('UNAUTHORIZED');
      const memberships = await findUserMemberships(database, payload.sub);
      return principalFromMemberships(memberships, `password:${payload.email}`);
    },
    getLogoutUrl() {
      return '/';
    },
  };
}
