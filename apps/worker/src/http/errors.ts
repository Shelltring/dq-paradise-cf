import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApiResponse, ErrorCode, Principal } from '@tuanzi/shared';
import type { WorkerEnv } from '../env';

export interface AppEnv {
  Bindings: WorkerEnv;
  Variables: {
    principal: Principal;
    traceId: string;
    body: unknown;
  };
}

const ERROR_STATUS: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  VALIDATION_ERROR: 400,
  METHOD_NOT_ALLOWED: 405,
  UNSUPPORTED_MEDIA_TYPE: 415,
  PAYLOAD_TOO_LARGE: 413,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  OFFLINE: 503,
  INTERNAL_ERROR: 500,
};

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHORIZED: '请先登录后再继续',
  FORBIDDEN: '当前身份无权执行此操作',
  VALIDATION_ERROR: '请求内容不合法',
  METHOD_NOT_ALLOWED: '此接口不支持该请求方法',
  UNSUPPORTED_MEDIA_TYPE: '请求内容必须使用 JSON',
  PAYLOAD_TOO_LARGE: '请求内容超过大小限制',
  NOT_FOUND: '请求的资源不存在',
  CONFLICT: '请求与当前数据状态冲突',
  RATE_LIMITED: '操作过于频繁，请稍后再试',
  OFFLINE: '当前处于离线状态',
  INTERNAL_ERROR: '服务暂时不可用，请稍后再试',
};

export class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = 'HttpError';
    this.status = ERROR_STATUS[code];
    this.code = code;
  }
}

export function sendSuccess<T>(
  c: Context<AppEnv>,
  data: T,
  status: ContentfulStatusCode = 200,
) {
  const body: ApiResponse<T> = {
    data,
    error: null,
    traceId: c.get('traceId'),
  };
  return c.json(body, status);
}

export function sendError(c: Context<AppEnv>, error: HttpError) {
  c.header('X-Trace-Id', c.get('traceId'));
  const body: ApiResponse<never> = {
    data: null,
    error: { code: error.code, message: error.message },
    traceId: c.get('traceId'),
  };
  return c.json(body, error.status as ContentfulStatusCode);
}
