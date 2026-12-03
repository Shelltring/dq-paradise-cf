import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthMe, LogoutResult, UserSummary } from '@tuanzi/shared';
import { apiClient } from './api';
import { clearCurrentUserCache, getAuthSnapshot, setCacheScope } from './cacheScope';
import { queryClient } from './query';

interface AuthValue {
  user: UserSummary | null;
  ledgerIds: string[];
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthMe>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AuthMe | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(async () => {
    setData(null);
    queryClient.clear();
    await clearCurrentUserCache();
  }, []);

  useEffect(() => {
    let active = true;
    apiClient.get<AuthMe>('/api/auth/me')
      .then((me) => {
        if (!active) return;
        setData(me);
        setCacheScope(me.user.id, me);
      })
      .catch(() => {
        if (!active) return;
        setData(navigator.onLine ? null : getAuthSnapshot());
      })
      .finally(() => { if (active) setLoading(false); });
    const unauthorized = () => { void clearSession(); };
    window.addEventListener('tuanzi:unauthorized', unauthorized);
    return () => {
      active = false;
      window.removeEventListener('tuanzi:unauthorized', unauthorized);
    };
  }, [clearSession]);

  const login = useCallback(async (email: string, password: string) => {
    const me = await apiClient.post<AuthMe>('/api/auth/login', { email, password });
    setData(me);
    setCacheScope(me.user.id, me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    let logoutUrl = '/';
    try {
      const result = await apiClient.post<LogoutResult>('/api/auth/logout', {});
      logoutUrl = result.logoutUrl;
    } catch {
      // 即使服务端登出失败，也必须先清空本地共享数据。
    } finally {
      await clearSession();
    }
    window.location.assign(logoutUrl);
  }, [clearSession]);

  const value = useMemo<AuthValue>(() => ({
    user: data?.user ?? null,
    ledgerIds: data?.ledgerIds ?? [],
    loading,
    login,
    logout,
  }), [data, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
