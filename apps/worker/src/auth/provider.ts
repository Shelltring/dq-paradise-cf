import type { Context } from 'hono';
import type { Principal } from '@tuanzi/shared';
import type { AppEnv } from '../http/errors';
import { HttpError } from '../http/errors';

export interface AuthProvider {
  authenticate(c: Context<AppEnv>): Promise<Principal>;
  getLogoutUrl(): string;
}

export async function requirePrincipal(c: Context<AppEnv>): Promise<Principal> {
  const principal = c.get('principal');
  if (!principal) throw new HttpError('UNAUTHORIZED');
  return principal;
}
