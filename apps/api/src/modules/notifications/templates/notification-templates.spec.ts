import {
  buildBackupDegradedTemplate,
  buildBackupFailedTemplate,
  buildHighSeverityAuditTemplate,
  buildRestoreCompletedTemplate,
  buildRestoreFailedTemplate,
  buildRetentionFailedTemplate,
  buildTestEmailTemplate,
} from './notification-templates';

describe('notification templates', () => {
  it('names every path that missed a backup copy', () => {
    const email = buildBackupDegradedTemplate({
      jobId: 'job-1',
      connectionName: 'Main DB',
      environment: 'prod',
      category: 'daily',
      failedReplicas: [
        { path: '/mnt/nas', error: 'EACCES' },
        { path: '/mnt/usb' },
      ],
      savedReplicas: 1,
      totalReplicas: 3,
    });

    expect(email.subject).toBe('Restobase — Backup missing copies: Main DB');
    expect(email.text).toContain('Backup saved to 1 of 3 paths for Main DB');
    expect(email.text).toContain('Failed path: /mnt/nas (EACCES)');
    expect(email.text).toContain('Failed path: /mnt/usb');
    expect(email.html).toContain('/mnt/nas');
  });

  it('renders clean light/dark adaptive HTML without hardcoded domains', () => {
    const email = buildTestEmailTemplate({
      triggeredBy: 'Alex <alex@example.org>',
      appUrl: 'https://panel.example.org',
      sentAt: new Date('2026-01-15T10:30:00.000Z'),
    });

    expect(email.subject).toBe('Restobase — Test email notification');
    expect(email.html).toContain('color-scheme: light dark');
    expect(email.html).toContain('@media (prefers-color-scheme: dark)');
    expect(email.html).toContain('Restobase');
    expect(email.html).toContain('https://panel.example.org/settings?tab=notifications');
    expect(email.html).not.toMatch(/restobase\.dev|restobase\.com/i);
    expect(email.html).not.toContain('text-transform: uppercase');
    expect(email.html).toContain('Alex &lt;alex@example.org&gt;');
    expect(email.text).toContain('Restobase');
  });

  it('escapes HTML characters in backup failure errors', () => {
    const email = buildBackupFailedTemplate({
      jobId: 'job-1',
      connectionName: 'Primary <DB>',
      environment: 'prod',
      category: 'daily',
      errorMessage: '<script>alert("xss")</script>',
    });

    expect(email.html).toContain('Primary &lt;DB&gt;');
    expect(email.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(email.html).not.toContain('<script>');
  });

  it('renders restore, retention, and audit templates without appUrl', () => {
    const restoreFailed = buildRestoreFailedTemplate({
      jobId: 'r-1',
      connectionName: 'Staging DB',
      environment: 'staging',
      errorMessage: 'Connection refused',
    });
    const restoreCompleted = buildRestoreCompletedTemplate({
      jobId: 'r-2',
      connectionName: 'Staging DB',
      environment: 'staging',
      triggeredBy: 'admin@example.org',
    });
    const retentionFailed = buildRetentionFailedTemplate({
      connectionSlug: 'primary-db',
      category: 'daily',
      errorMessage: 'S3 timeout',
    });
    const auditAlert = buildHighSeverityAuditTemplate({
      action: 'connection.delete',
      username: 'admin@example.org',
      resourceType: 'connection',
      resourceId: 'conn-1',
      outcome: 'success',
    });

    for (const email of [restoreFailed, restoreCompleted, retentionFailed, auditAlert]) {
      expect(email.subject).toContain('Restobase');
      expect(email.html).toContain('Restobase');
      expect(email.text.length).toBeGreaterThan(20);
      expect(email.html).not.toContain('Manage notification preferences');
    }
  });
});
