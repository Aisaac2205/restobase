import {
  createAuthAuditBeforeHook,
  createAuthAuditHook,
} from './auth-audit-hook';
import type { AuthHookContext } from './auth-audit-hook';

const headers = (values: Record<string, string>): Headers =>
  new Headers(values);

const createRecorder = (): {
  exec: (sql: string, params: readonly unknown[]) => Promise<void>;
  rows: readonly unknown[][];
} => {
  const rows: readonly unknown[][] = [];
  return {
    exec: async (_sql, params) => {
      (rows as unknown[][]).push([...params]);
    },
    rows,
  };
};

describe('createAuthAuditHook', () => {
  it('records a rejected sign-in with the client address forwarded by nginx', async () => {
    const { exec, rows } = createRecorder();
    const hook = createAuthAuditHook(exec);

    const ctx: AuthHookContext = {
      path: '/sign-in/email',
      body: { email: 'someone@example.com', password: 'hunter2' },
      headers: headers({ 'x-real-ip': '203.0.113.7' }),
      context: { returned: new Error('Invalid credentials') },
    };

    await hook(ctx);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('auth.sign-in.email');
    expect(rows[0]).toContain('failure');
    expect(rows[0]).toContain('203.0.113.7');
  });

  it('never writes the submitted password into the trail', async () => {
    const { exec, rows } = createRecorder();
    const hook = createAuthAuditHook(exec);

    await hook({
      path: '/sign-in/email',
      body: { email: 'someone@example.com', password: 'hunter2' },
      headers: headers({ 'x-real-ip': '203.0.113.7' }),
      context: { returned: new Error('Invalid credentials') },
    });

    expect(JSON.stringify(rows[0])).not.toContain('hunter2');
  });

  it('writes nothing for endpoints outside the audited set', async () => {
    const { exec, rows } = createRecorder();
    const hook = createAuthAuditHook(exec);

    await hook({
      path: '/get-session',
      headers: headers({ 'x-real-ip': '203.0.113.7' }),
      context: { returned: { session: {} } },
    });

    expect(rows).toHaveLength(0);
  });

  it('attributes /sign-out to the signed-in user captured before session deletion', async () => {
    const { exec, rows } = createRecorder();
    const beforeHook = createAuthAuditBeforeHook(async () => ({
      id: 'user-7',
      email: 'operator@example.com',
    }));
    const afterHook = createAuthAuditHook(exec);

    // Same shared context object across before and after, mirroring Better Auth.
    // By the time hooks.after runs on /sign-out, newSession and session are null.
    const sharedContext = { returned: { success: true }, newSession: null, session: null };
    const ctx: AuthHookContext = {
      path: '/sign-out',
      headers: headers({ 'x-forwarded-for': '198.51.100.12, 10.0.0.1' }),
      context: sharedContext,
    };

    await beforeHook(ctx);
    await afterHook(ctx);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('auth.sign-out');
    expect(rows[0]).toContain('user-7');
    expect(rows[0]).toContain('operator@example.com');
    expect(rows[0]).toContain('198.51.100.12');
  });

  it('skips session lookups on /sign-in/email and non-audited polling routes', async () => {
    const resolver = jest.fn();
    const beforeHook = createAuthAuditBeforeHook(resolver);

    await beforeHook({ path: '/sign-in/email', context: {} });
    await beforeHook({ path: '/get-session', context: {} });

    expect(resolver).not.toHaveBeenCalled();
  });
});
