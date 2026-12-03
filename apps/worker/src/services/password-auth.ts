import type { AuthMe, Database, LoginInput } from '@tuanzi/shared';
import type { WorkerEnv } from '../env';
import { HttpError } from '../http/errors';
import { findIdentityMemberships } from '../auth/repository';
import { principalFromMemberships } from '../auth/service';
import {
  clearSessionCookie,
  createSessionToken,
  hashBucket,
  passwordDigest,
  passwordMatches,
  sessionCookie,
  SESSION_MAX_AGE,
} from '../auth/session';
import { AuthService } from '../auth/service';

const MAX_FAILURES = 5;
const WINDOW_MS = 60_000;

interface LoginResult {
  me: AuthMe;
  cookie: string;
}

function configuredUsers(env: WorkerEnv): Array<{ email: string; password: string }> {
  return [
    { email: env.AUTH_USER_1_EMAIL, password: env.AUTH_USER_1_PASSWORD },
    { email: env.AUTH_USER_2_EMAIL, password: env.AUTH_USER_2_PASSWORD },
  ]
    .filter((item): item is { email: string; password: string } => Boolean(item.email && item.password))
    .map((item) => ({ email: item.email.trim().toLowerCase(), password: item.password }));
}

export class PasswordAuthService {
  private readonly authService: AuthService;

  constructor(private readonly database: Database, private readonly env: WorkerEnv) {
    this.authService = new AuthService(database);
  }

  async login(input: LoginInput, ip: string): Promise<LoginResult> {
    const secret = this.env.SESSION_SECRET;
    const users = configuredUsers(this.env);
    if (!secret || users.length !== 2) throw new HttpError('INTERNAL_ERROR', '登录尚未配置');

    const email = input.email.trim().toLowerCase();
    const now = Date.now();
    const bucket = await hashBucket(`${ip}:${Math.floor(now / WINDOW_MS)}:${email}`);
    await this.database.run('DELETE FROM auth_login_attempts WHERE expires_at < ?', [now]);
    const attempt = await this.database.get<{ failures: number }>(
      'SELECT failures FROM auth_login_attempts WHERE bucket = ?',
      [bucket],
    );
    if (Number(attempt?.failures ?? 0) >= MAX_FAILURES) {
      throw new HttpError('RATE_LIMITED', '登录失败次数过多，请稍后再试');
    }

    const configured = users.find((item) => item.email === email);
    const passwordOk = await passwordMatches(input.password, configured?.password ?? (await this.dummyPassword()));
    const memberships = configured && passwordOk
      ? await findIdentityMemberships(this.database, 'cloudflare-access', email)
      : [];
    if (!configured || !passwordOk || memberships.length === 0) {
      await this.database.run(
        `INSERT INTO auth_login_attempts (bucket, failures, expires_at) VALUES (?, 1, ?)
         ON CONFLICT(bucket) DO UPDATE SET failures = failures + 1, expires_at = excluded.expires_at`,
        [bucket, Math.floor(now / WINDOW_MS) * WINDOW_MS + WINDOW_MS * 2],
      );
      throw new HttpError('UNAUTHORIZED', '邮箱或密码不正确');
    }

    await this.database.run('DELETE FROM auth_login_attempts WHERE bucket = ?', [bucket]);
    const principal = principalFromMemberships(memberships, `password:${email}`);
    const token = await createSessionToken({
      sub: principal.userId,
      email,
      exp: now + SESSION_MAX_AGE * 1000,
    }, secret);
    return {
      me: await this.authService.me(principal),
      cookie: sessionCookie(token, this.env.ENVIRONMENT === 'production'),
    };
  }

  clearCookie(): string {
    return clearSessionCookie(this.env.ENVIRONMENT === 'production');
  }

  private async dummyPassword(): Promise<string> {
    const digest = await passwordDigest('not-a-configured-password');
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
}
