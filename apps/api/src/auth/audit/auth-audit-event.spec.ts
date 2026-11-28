import { toAuthAuditEvent } from './auth-audit-event';

describe('toAuthAuditEvent', () => {
  it('records a failed email sign-in with the attempted address and no user id', () => {
    const event = toAuthAuditEvent({
      path: '/sign-in/email',
      failed: true,
      body: { email: 'someone@example.com', password: 'hunter2' },
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      user: null,
    });

    expect(event).toEqual({
      action: 'auth.sign-in.email',
      outcome: 'failure',
      severity: 'medium',
      userId: 'anonymous',
      username: 'someone@example.com',
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      resourceType: 'Auth',
      resourceId: 'sign-in/email',
      metadata: {},
    });
  });

  it('ignores high-frequency session reads so they never reach the audit trail', () => {
    const event = toAuthAuditEvent({
      path: '/get-session',
      failed: false,
      body: {},
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      user: { id: 'user-1', email: 'someone@example.com' },
    });

    expect(event).toBeNull();
  });

  it('rates a successful password change above a routine sign-in', () => {
    const changed = toAuthAuditEvent({
      path: '/change-password',
      failed: false,
      body: {},
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      user: { id: 'user-1', email: 'someone@example.com' },
    });

    expect(changed?.severity).toBe('high');
  });

  it('attributes a successful sign-in to the authenticated user', () => {
    const event = toAuthAuditEvent({
      path: '/sign-in/email',
      failed: false,
      body: { email: 'someone@example.com' },
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      user: { id: 'user-1', email: 'someone@example.com' },
    });

    expect(event).toMatchObject({
      outcome: 'success',
      severity: 'low',
      userId: 'user-1',
      username: 'someone@example.com',
    });
  });

  it('audits admin role changes at critical severity with target metadata and never downgrades on failure', () => {
    const succeeded = toAuthAuditEvent({
      path: '/admin/set-role',
      failed: false,
      body: { userId: 'target-42', role: 'admin' },
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0',
      user: { id: 'admin-1', email: 'admin@example.com' },
    });

    expect(succeeded).toEqual({
      action: 'auth.admin.set-role',
      outcome: 'success',
      severity: 'critical',
      userId: 'admin-1',
      username: 'admin@example.com',
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0',
      resourceType: 'Auth',
      resourceId: 'admin/set-role',
      metadata: { targetUserId: 'target-42', role: 'admin' },
    });

    const rejected = toAuthAuditEvent({
      path: '/admin/set-role',
      failed: true,
      body: { userId: 'target-42', role: 'admin' },
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0',
      user: { id: 'user-9', email: 'intruder@example.com' },
    });

    expect(rejected).toMatchObject({
      outcome: 'failure',
      severity: 'critical',
      userId: 'user-9',
      username: 'intruder@example.com',
      metadata: { targetUserId: 'target-42', role: 'admin' },
    });
  });

  it('audits admin user creation and password resets without leaking passwords', () => {
    const created = toAuthAuditEvent({
      path: '/admin/create-user',
      failed: false,
      body: {
        email: 'new.user@example.com',
        name: 'New User',
        role: 'user',
        password: 'super-secret-password',
      },
      ipAddress: '10.0.0.5',
      userAgent: 'Mozilla/5.0',
      user: { id: 'admin-1', email: 'admin@example.com' },
    });

    expect(created).toMatchObject({
      action: 'auth.admin.create-user',
      severity: 'high',
      userId: 'admin-1',
      username: 'admin@example.com',
      metadata: {
        targetEmail: 'new.user@example.com',
        targetName: 'New User',
        role: 'user',
      },
    });
    expect(JSON.stringify(created)).not.toContain('super-secret-password');
  });

  it('ignores read-only admin listing endpoints so browsing users does not flood audit_logs', () => {
    const event = toAuthAuditEvent({
      path: '/admin/list-users',
      failed: false,
      body: {},
      ipAddress: '10.0.0.5',
      userAgent: 'Mozilla/5.0',
      user: { id: 'admin-1', email: 'admin@example.com' },
    });

    expect(event).toBeNull();
  });
});
