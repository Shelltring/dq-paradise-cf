import type { Database } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import type { WorkerEnv } from '../env';
import type { AuthProvider } from './provider';
import { findLegacyMemberships } from './repository';
import { principalFromMemberships } from './service';

const DEV_PROVIDER = 'development';

export function createDevAuth(database: Database): AuthProvider {
  return {
    async authenticate(c) {
      const env = c.env as WorkerEnv;
      if (env.ENVIRONMENT !== 'local') {
        throw new HttpError('FORBIDDEN', '开发认证仅允许在本地环境使用');
      }

      const legacyId = c.req.header('X-Dev-User-Legacy-Id')?.trim()
        || env.DEV_USER_LEGACY_ID?.trim()
        || '';
      if (!legacyId) throw new HttpError('FORBIDDEN', '未配置开发用户');

      const memberships = await findLegacyMemberships(database, legacyId);
      return principalFromMemberships(memberships, `${DEV_PROVIDER}:${legacyId}`);
    },
    getLogoutUrl() {
      return '/';
    },
  };
}
