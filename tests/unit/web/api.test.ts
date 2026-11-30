import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient } from '../../../apps/web/src/lib/api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiClient', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('encodes GET query values and unwraps unified data', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({
      data: { value: 1 },
      error: null,
      traceId: 'trace-get',
    }));
    const result = await apiClient.get<{ value: number }>('/api/test', {
      month: '2026-11',
      page: 2,
      enabled: true,
    });
    expect(result).toEqual({ value: 1 });
    expect(fetch).toHaveBeenCalledWith(
      '/api/test?month=2026-11&page=2&enabled=true',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
  });

  it('sends POST as JSON with no-store cache', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({
      data: { created: true },
      error: null,
      traceId: 'trace-post',
    }));
    await apiClient.post('/api/test', { amount: '12.34' });
    expect(fetch).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it('rejects non-JSON responses instead of leaking a SyntaxError', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('<html>login</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    }));
    await expect(apiClient.get('/api/test')).rejects.toEqual(
      expect.objectContaining<Partial<ApiError>>({ name: 'ApiError', code: 'INTERNAL_ERROR' }),
    );
  });

  it('throws ApiError with code, status and traceId from the envelope', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({
      data: null,
      error: { code: 'VALIDATION_ERROR', message: '金额不合法' },
      traceId: 'trace-error',
    }, 400));
    await expect(apiClient.get('/api/test')).rejects.toEqual(
      expect.objectContaining<Partial<ApiError>>({
        name: 'ApiError',
        code: 'VALIDATION_ERROR',
        status: 400,
        traceId: 'trace-error',
      }),
    );
  });
});
