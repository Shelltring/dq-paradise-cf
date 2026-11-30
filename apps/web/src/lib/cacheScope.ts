import type { AuthMe } from '@tuanzi/shared';

const SCOPE_KEY = 'tuanzi.cacheScope.v1';
const AUTH_KEY = 'tuanzi.authSnapshot.v1';
const SNAPSHOT_KEY = 'tuanzi.snapshotAt.v1';

export interface CacheScope {
  userId: string;
  updatedAt: string;
}

export function setCacheScope(userId: string, profile: AuthMe): void {
  const scope: CacheScope = { userId, updatedAt: new Date().toISOString() };
  localStorage.setItem(SCOPE_KEY, JSON.stringify(scope));
  localStorage.setItem(AUTH_KEY, JSON.stringify(profile));
}

export function getCacheScope(): CacheScope | null {
  try {
    const value = JSON.parse(localStorage.getItem(SCOPE_KEY) ?? 'null') as CacheScope | null;
    return value?.userId ? value : null;
  } catch {
    return null;
  }
}

export function getAuthSnapshot(): AuthMe | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as AuthMe | null;
  } catch {
    return null;
  }
}

export function setLastSnapshotAt(value: string): void {
  localStorage.setItem(SNAPSHOT_KEY, value);
}

export function getLastSnapshotAt(): string | null {
  return localStorage.getItem(SNAPSHOT_KEY);
}

export async function clearCurrentUserCache(): Promise<void> {
  const scope = getCacheScope();
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(SNAPSHOT_KEY);
  if (!scope || !('caches' in globalThis)) {
    localStorage.removeItem(SCOPE_KEY);
    return;
  }
  const prefix = `tuanzi-api-${scope.userId}-`;
  const names = await caches.keys();
  await Promise.all(names
    .filter((name) => name.startsWith(prefix) || name === 'tuanzi-api-anonymous-v1')
    .map((name) => caches.delete(name)));
  localStorage.removeItem(SCOPE_KEY);
}
