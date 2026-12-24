import { createAuthSecurityHook } from './auth-security-hook';
import { SESSION_ABSOLUTE_TIMEOUT_MS } from '../session-lifetime';

const mockGetSessionFromCtx = jest.fn();
jest.mock('better-auth/api', () => ({
  createAuthMiddleware: (handler: unknown) => handler,
  getSessionFromCtx: (...args: unknown[]) => mockGetSessionFromCtx(...args),
  APIError: {
    from: (status: string, body: { code: string; message: string }) => {
      const codes: Record<string, number> = {
        BAD_REQUEST: 400,
        UNAUTHORIZED: 401,
        FORBIDDEN: 403,
        TOO_MANY_REQUESTS: 429,
      };
      return Object.assign(new Error(body.message), {
        name: 'APIError',
        status,
        statusCode: codes[status] ?? 500,
        body,
      });
    },
  },
}));

describe('createAuthSecurityHook', () => {
  const deleteSession = jest.fn();
  const findCredentialAccount = jest.fn();
  const verifyPassword = jest.fn();

  function buildCtx(overrides: Record<string, unknown> = {}) {
    return {
      path: '/admin/create-user',
      request: new Request('http://localhost/api/auth/admin/create-user', { method: 'POST' }),
      headers: new Headers(),
      body: {},
      context: {
        internalAdapter: {
          deleteSession,
          findCredentialAccount,
        },
        password: {
          verify: verifyPassword,
        },
      },
      ...overrides,
    };
  }

  function activeSession(createdAt = new Date()) {
    return {
      user: { id: 'admin-1', email: 'admin@example.com', role: 'admin' },
      session: { id: 'sess-1', token: 'tok-1', createdAt },
    };
  }

  beforeEach(() => {
    mockGetSessionFromCtx.mockReset();
    deleteSession.mockReset();
    findCredentialAccount.mockReset();
    verifyPassword.mockReset();
    mockGetSessionFromCtx.mockResolvedValue(activeSession());
    findCredentialAccount.mockResolvedValue({ password: 'hashed-password' });
    verifyPassword.mockResolvedValue(true);
  });

  describe('SEC-01: public sign-up block', () => {
    it('blocks HTTP requests to /sign-up/email', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(buildCtx({ path: '/sign-up/email' })),
      ).rejects.toMatchObject({ statusCode: 403, body: { code: 'SIGN_UP_DISABLED' } });
    });

    it('blocks HTTP requests to /sign-up subpaths', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(buildCtx({ path: '/sign-up' })),
      ).rejects.toMatchObject({ statusCode: 403, body: { code: 'SIGN_UP_DISABLED' } });
    });
  });

  describe('SEC-11: 8-hour absolute session timeout', () => {
    it('deletes expired sessions and rejects with 401 on /api/auth/* routes', async () => {
      const expiredAt = new Date(Date.now() - SESSION_ABSOLUTE_TIMEOUT_MS - 1_000);
      mockGetSessionFromCtx.mockResolvedValue(activeSession(expiredAt));
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(buildCtx({ path: '/admin/list-users' })),
      ).rejects.toMatchObject({ statusCode: 401, body: { code: 'SESSION_EXPIRED' } });
      expect(deleteSession).toHaveBeenCalledWith('tok-1');
    });

    it('allows /sign-out even when the session is past the absolute timeout', async () => {
      const expiredAt = new Date(Date.now() - SESSION_ABSOLUTE_TIMEOUT_MS - 1_000);
      mockGetSessionFromCtx.mockResolvedValue(activeSession(expiredAt));
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(hook(buildCtx({ path: '/sign-out' }))).resolves.toBeUndefined();
      expect(deleteSession).not.toHaveBeenCalled();
    });

    it('allows active sessions within the 8-hour window', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(hook(buildCtx({ path: '/admin/list-users' }))).resolves.toBeUndefined();
      expect(deleteSession).not.toHaveBeenCalled();
    });
  });

  describe('SEC-06: admin step-up confirmation and self-password reset block', () => {
    it('forbids targeting the caller own userId on /admin/set-user-password', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(
          buildCtx({
            path: '/admin/set-user-password',
            body: { userId: 'admin-1', newPassword: 'correct horse battery staple', currentPassword: 'ok' },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 403, body: { code: 'CANNOT_RESET_OWN_PASSWORD' } });
    });

    it.each(['/admin/set-user-password', '/admin/create-user', '/admin/set-role'])(
      'requires currentPassword on HTTP %s',
      async (path) => {
        const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

        await expect(
          hook(buildCtx({ path, body: { userId: 'user-2', role: 'admin' } })),
        ).rejects.toMatchObject({ statusCode: 400, body: { code: 'CURRENT_PASSWORD_REQUIRED' } });
      },
    );

    it('rejects an invalid currentPassword and locks after 5 failed attempts', async () => {
      verifyPassword.mockResolvedValue(false);
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      for (let i = 0; i < 5; i += 1) {
        await expect(
          hook(
            buildCtx({
              path: '/admin/set-role',
              body: { userId: 'user-2', role: 'admin', currentPassword: 'wrong' },
            }),
          ),
        ).rejects.toMatchObject({ statusCode: 403, body: { code: 'INVALID_CURRENT_PASSWORD' } });
      }

      await expect(
        hook(
          buildCtx({
            path: '/admin/set-role',
            body: { userId: 'user-2', role: 'admin', currentPassword: 'wrong' },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 429, body: { code: 'TOO_MANY_CONFIRMATION_ATTEMPTS' } });
    });

    it('allows HTTP /admin/set-user-password for another user when currentPassword verifies', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(
          buildCtx({
            path: '/admin/set-user-password',
            body: { userId: 'user-2', newPassword: 'correct horse battery staple', currentPassword: 'valid' },
          }),
        ),
      ).resolves.toBeUndefined();
      expect(verifyPassword).toHaveBeenCalledWith({ hash: 'hashed-password', password: 'valid' });
    });

    it('allows server-side /admin/create-user (no ctx.request) without currentPassword', async () => {
      const hook = createAuthSecurityHook() as unknown as (ctx: unknown) => Promise<void>;

      await expect(
        hook(
          buildCtx({
            path: '/admin/create-user',
            request: undefined,
            headers: undefined,
            body: { email: 'ops@example.com', password: 'correct horse battery staple', name: 'Admin', role: 'admin' },
          }),
        ),
      ).resolves.toBeUndefined();
    });
  });
});
