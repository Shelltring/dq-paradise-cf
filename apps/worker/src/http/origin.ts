import type { Context } from 'hono';
import type { AppEnv } from './errors';
import { HttpError } from './errors';

export function assertSameOrigin(c: Context<AppEnv>): void {
  const origin = c.req.header('Origin');
  if (!origin) throw new HttpError('FORBIDDEN', '写请求必须来自同源页面');

  try {
    if (new URL(origin).origin !== new URL(c.req.url).origin) {
      throw new HttpError('FORBIDDEN', '写请求必须来自同源页面');
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError('FORBIDDEN', '写请求来源不合法');
  }
}
