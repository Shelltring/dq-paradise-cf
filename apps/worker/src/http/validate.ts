import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './errors';
import { HttpError } from './errors';
import { assertSameOrigin } from './origin';

export const MAX_JSON_BODY_BYTES = 32 * 1024;

function assertJsonContentType(c: Parameters<MiddlewareHandler<AppEnv>>[0]): void {
  const contentType = c.req.header('Content-Type') ?? '';
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') throw new HttpError('UNSUPPORTED_MEDIA_TYPE');
}

async function readLimitedBody(c: Parameters<MiddlewareHandler<AppEnv>>[0]): Promise<Uint8Array> {
  const body = c.req.raw.body;
  if (!body) return new Uint8Array();

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_JSON_BODY_BYTES) throw new HttpError('PAYLOAD_TOO_LARGE');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function parseJsonBody(c: Parameters<MiddlewareHandler<AppEnv>>[0]): Promise<unknown> {
  const contentLength = Number(c.req.header('Content-Length') ?? 0);
  if (contentLength > MAX_JSON_BODY_BYTES) throw new HttpError('PAYLOAD_TOO_LARGE');

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await readLimitedBody(c));
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError('VALIDATION_ERROR', '请求体不是有效的 JSON');
  }
}

export const jsonBodyMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== 'POST') {
    await next();
    return;
  }

  assertSameOrigin(c);
  assertJsonContentType(c);
  c.set('body', await parseJsonBody(c));
  await next();
};
