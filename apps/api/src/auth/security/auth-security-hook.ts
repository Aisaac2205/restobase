import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { FailedConfirmationLimiter } from '../../modules/connections/failed-confirmation-limiter';
import { isPastAbsoluteTimeout } from '../session-lifetime';

type AuthContext = Parameters<typeof getSessionFromCtx>[0];

const STEP_UP_ADMIN_PATHS: ReadonlySet<string> = new Set([
  '/admin/set-user-password',
  '/admin/create-user',
  '/admin/set-role',
]);

const TIMEOUT_EXEMPT_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/email',
  '/sign-out',
  '/request-password-reset',
  '/reset-password',
  '/ok',
  '/error',
]);

const MAX_CONFIRMATION_FAILURES = 5;
const CONFIRMATION_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_USERS = 10_000;

function readString(source: unknown, key: string): string | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

function isSignUpPath(path: string): boolean {
  return path === '/sign-up' || path.startsWith('/sign-up/');
}

interface SecurityInternalAdapter {
  deleteSession(token: string): Promise<unknown>;
  findCredentialAccount(userId: string): Promise<{ password?: string | null } | null>;
}

interface SecurityPasswordHelper {
  verify(data: { hash: string; password: string }): Promise<boolean>;
}

export function createAuthSecurityHook() {
  const confirmationLimiter = new FailedConfirmationLimiter({
    maxFailures: MAX_CONFIRMATION_FAILURES,
    windowMs: CONFIRMATION_WINDOW_MS,
    maxKeys: MAX_TRACKED_USERS,
  });

  return createAuthMiddleware(async (ctx) => {
    const isHttpRequest = Boolean((ctx as { request?: unknown }).request);

    if (isHttpRequest && isSignUpPath(ctx.path)) {
      throw APIError.from('FORBIDDEN', {
        code: 'SIGN_UP_DISABLED',
        message: 'Public registration is disabled',
      });
    }

    const needsTimeoutCheck =
      !TIMEOUT_EXEMPT_PATHS.has(ctx.path) &&
      (isHttpRequest || Boolean(ctx.headers));
    const needsStepUp = isHttpRequest && STEP_UP_ADMIN_PATHS.has(ctx.path);

    if (!needsTimeoutCheck && !needsStepUp) {
      return;
    }

    const session = await getSessionFromCtx(ctx, {
      disableCookieCache: true,
      disableRefresh: true,
    });

    if (session && needsTimeoutCheck && isPastAbsoluteTimeout(session.session.createdAt)) {
      const adapter = ctx.context.internalAdapter as unknown as SecurityInternalAdapter;
      await adapter.deleteSession(session.session.token);
      throw APIError.from('UNAUTHORIZED', {
        code: 'SESSION_EXPIRED',
        message: 'Session absent or expired',
      });
    }

    if (!needsStepUp || !session) {
      return;
    }

    if (
      ctx.path === '/admin/set-user-password' &&
      readString(ctx.body, 'userId') === session.user.id
    ) {
      throw APIError.from('FORBIDDEN', {
        code: 'CANNOT_RESET_OWN_PASSWORD',
        message: 'Use change-password with your current password to change your own password',
      });
    }

    const currentPassword = readString(ctx.body, 'currentPassword');
    if (!currentPassword) {
      throw APIError.from('BAD_REQUEST', {
        code: 'CURRENT_PASSWORD_REQUIRED',
        message: 'Current password confirmation is required',
      });
    }

    const adapter = ctx.context.internalAdapter as unknown as SecurityInternalAdapter;
    const passwordHelper = ctx.context.password as unknown as SecurityPasswordHelper;

    const attempt = await confirmationLimiter.attempt(session.user.id, async () => {
      const account = await adapter.findCredentialAccount(session.user.id);
      if (!account?.password) return false;
      return passwordHelper.verify({
        hash: account.password,
        password: currentPassword,
      });
    });

    if (attempt.outcome === 'locked') {
      throw APIError.from('TOO_MANY_REQUESTS', {
        code: 'TOO_MANY_CONFIRMATION_ATTEMPTS',
        message: 'Too many failed password confirmation attempts. Try again later.',
      });
    }

    if (attempt.outcome === 'refused') {
      throw APIError.from('FORBIDDEN', {
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Invalid current password',
      });
    }
  });
}

export type AuthSecurityContext = AuthContext;
