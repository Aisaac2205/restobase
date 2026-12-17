import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { NotificationsService } from './notifications.service';
import { NotificationsRepository } from './notifications.repository';
import { EmailProvider } from './interfaces/email-provider.interface';
import { NotificationSettingsEntity } from '../../database/entities/notification-settings.entity';
import { SEND_EMAIL_JOB_NAME } from './notifications.constants';

function makeSettings(
  overrides: Partial<NotificationSettingsEntity> = {},
): NotificationSettingsEntity {
  return {
    id: 'default',
    enabled: true,
    notifyAdmins: true,
    recipients: ['ops@example.org'],
    onBackupFailed: true,
    onRestoreFailed: true,
    onRestoreCompleted: false,
    onRetentionFailed: true,
    onHighSeverityAudit: false,
    digestFrequency: 'off',
    updatedBy: null,
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('NotificationsService', () => {
  let repository: jest.Mocked<NotificationsRepository>;
  let emailProvider: jest.Mocked<EmailProvider>;
  let queue: jest.Mocked<Pick<Queue, 'add'>>;
  let configService: ConfigService;
  let service: NotificationsService;

  beforeEach(() => {
    repository = {
      getOrCreateSettings: jest.fn().mockResolvedValue(makeSettings()),
      saveSettings: jest.fn().mockImplementation(async (s) => s),
      findActiveAdminEmails: jest.fn().mockResolvedValue(['admin@example.org']),
    } as unknown as jest.Mocked<NotificationsRepository>;

    emailProvider = {
      isConfigured: jest.fn().mockReturnValue(true),
      getFromAddress: jest.fn().mockReturnValue('Restobase <alerts@example.org>'),
      send: jest.fn().mockResolvedValue({ id: 'email-123' }),
    };

    queue = {
      add: jest.fn().mockResolvedValue({ id: 'job-1' }),
    };

    configService = {
      get: jest.fn((key: string) =>
        key === 'resend.appUrl' ? 'https://panel.example.org' : undefined,
      ),
    } as unknown as ConfigService;

    service = new NotificationsService(
      repository,
      emailProvider,
      configService,
      queue as unknown as Queue,
    );
  });

  it('enqueues backup failed email to deduplicated recipients and admins', async () => {
    repository.findActiveAdminEmails.mockResolvedValue([
      'admin@example.org',
      'ops@example.org',
    ]);

    await service.notifyBackupFailed({
      jobId: 'job-1',
      connectionName: 'Main DB',
      environment: 'prod',
      category: 'daily',
      errorMessage: 'Disk full',
    });

    expect(queue.add).toHaveBeenCalledWith(
      SEND_EMAIL_JOB_NAME,
      expect.objectContaining({
        eventType: 'backup.failed',
        to: ['ops@example.org', 'admin@example.org'],
        subject: 'Restobase — Backup failed: Main DB',
      }),
      expect.objectContaining({ attempts: 3 }),
    );
  });

  it('sends a backup with missing copies under the backup-failure rule', async () => {
    const degraded = {
      jobId: 'job-1',
      connectionName: 'Main DB',
      environment: 'prod',
      category: 'daily',
      failedReplicas: [{ path: '/mnt/nas', error: 'EACCES' }],
      savedReplicas: 2,
      totalReplicas: 3,
    };

    await service.notifyBackupDegraded(degraded);

    expect(queue.add).toHaveBeenCalledWith(
      SEND_EMAIL_JOB_NAME,
      expect.objectContaining({
        eventType: 'backup.degraded',
        subject: 'Restobase — Backup missing copies: Main DB',
      }),
      expect.anything(),
    );

    queue.add.mockClear();
    repository.getOrCreateSettings.mockResolvedValue(makeSettings({ onBackupFailed: false }));
    await service.notifyBackupDegraded(degraded);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('does not enqueue when provider is unconfigured', async () => {
    emailProvider.isConfigured.mockReturnValue(false);

    await service.notifyBackupFailed({
      jobId: 'job-1',
      connectionName: 'Main DB',
      environment: 'prod',
      category: 'daily',
      errorMessage: 'Disk full',
    });

    expect(queue.add).not.toHaveBeenCalled();
  });

  it('does not enqueue when specific rule is disabled', async () => {
    repository.getOrCreateSettings.mockResolvedValue(
      makeSettings({ onRestoreCompleted: false }),
    );

    await service.notifyRestoreCompleted({
      jobId: 'r-1',
      connectionName: 'Staging DB',
      environment: 'staging',
      triggeredBy: 'admin@example.org',
    });

    expect(queue.add).not.toHaveBeenCalled();
  });

  it('throws BadRequestException on sendTestEmail when Resend is not configured', async () => {
    emailProvider.isConfigured.mockReturnValue(false);

    await expect(
      service.sendTestEmail({ id: 'u1', email: 'admin@example.org', name: 'Admin', role: 'admin' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('sends test email directly through provider when configured', async () => {
    const result = await service.sendTestEmail(
      { id: 'u1', email: 'admin@example.org', name: 'Admin', role: 'admin' },
      'Test@Example.org',
    );

    expect(result).toEqual({ id: 'email-123', to: 'test@example.org' });
    expect(emailProvider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ['test@example.org'],
        subject: 'Restobase — Test email notification',
      }),
    );
  });

  it('normalizes and deduplicates recipients on updateSettings', async () => {
    const response = await service.updateSettings(
      {
        recipients: [' Ops@Example.org ', 'ops@example.org', 'team@example.org'],
        onRestoreCompleted: true,
      },
      { id: 'u1', email: 'admin@example.org', name: 'Admin', role: 'admin' },
    );

    expect(response.settings.recipients).toEqual([
      'ops@example.org',
      'team@example.org',
    ]);
    expect(response.settings.onRestoreCompleted).toBe(true);
    expect(response.settings.updatedBy).toBe('admin@example.org');
  });
});
