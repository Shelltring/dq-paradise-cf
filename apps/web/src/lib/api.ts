import type { ApiResponse, ErrorCode } from '@tuanzi/shared';
import { getCacheScope, setLastSnapshotAt } from './cacheScope';

export type QueryValue = string | number | boolean | undefined;
export type QueryParams = Record<string, QueryValue>;

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly traceId: string;

  constructor(code: ErrorCode, message: string, status: number, traceId: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.traceId = traceId;
  }
}

function buildQuery(query?: QueryParams): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('INTERNAL_ERROR', '网络连接失败，请稍后重试', 0, '');
  }
  const snapshotAt = response.headers.get('X-Tuanzi-Snapshot-At');
  if (snapshotAt) setLastSnapshotAt(snapshotAt);
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new ApiError('INTERNAL_ERROR', '服务返回了非预期内容，请重新登录', response.status, '');
  }
  const body = await response.json() as ApiResponse<T>;
  if (!response.ok || body.error) {
    const error = new ApiError(
      body.error?.code ?? 'INTERNAL_ERROR',
      body.error?.message ?? '请求失败',
      response.status,
      body.traceId,
    );
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tuanzi:unauthorized', { detail: error }));
    }
    throw error;
  }
  return body.data as T;
}

export const apiClient = {
  get<T>(path: string, query?: QueryParams, signal?: AbortSignal): Promise<T> {
    const scope = getCacheScope();
    return request<T>(`${path}${buildQuery(query)}`, {
      credentials: 'same-origin',
      ...(scope ? { headers: { 'X-Tuanzi-Cache-Scope': scope.userId } } : {}),
      ...(signal ? { signal } : {}),
    });
  },
  post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    return request<T>(path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  },
};
