import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { NotificationSettingsEntity } from '../../database/entities/notification-settings.entity';
import { AuthUser } from '../../auth/decorators/current-user.decorator';
import {
  EMAIL_PROVIDER,
  NOTIFICATIONS_QUEUE_NAME,
  SEND_EMAIL_JOB_NAME,
} from './notifications.constants';
import { EmailProvider } from './interfaces/email-provider.interface';
import {
  BackupDegradedNotification,
  BackupFailedNotification,
  HighSeverityAuditNotification,
  NotificationProviderStatus,
  NotificationSettingsResponse,
  RestoreCompletedNotification,
  RestoreFailedNotification,
  RetentionFailedNotification,
  SendTestEmailResponse,
} from './interfaces/notification-events.interface';
import { NotificationsRepository } from './notifications.repository';
import { UpdateNotificationSettingsDto } from './dto/update-notification-settings.dto';
import { SendEmailJobPayload } from './notifications.processor';
import {
  buildBackupDegradedTemplate,
  buildBackupFailedTemplate,
  buildHighSeverityAuditTemplate,
  buildRestoreCompletedTemplate,
  buildRestoreFailedTemplate,
  buildRetentionFailedTemplate,
  buildTestEmailTemplate,
  RenderedEmail,
} from './templates/notification-templates';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: EmailProvider,
    private readonly configService: ConfigService,
    @Optional()
    @InjectQueue(NOTIFICATIONS_QUEUE_NAME)
    private readonly notificationsQueue?: Queue<SendEmailJobPayload>,
  ) {}

  private get appUrl(): string | undefined {
    const url = (this.configService.get<string>('resend.appUrl') ?? '').trim();
    return url.length > 0 ? url : undefined;
  }

  getStatus(): NotificationProviderStatus {
    return {
      provider: 'resend',
      configured: this.emailProvider.isConfigured(),
      from: this.emailProvider.getFromAddress(),
    };
  }

  async getSettingsWithStatus(): Promise<NotificationSettingsResponse> {
    const settings = await this.notificationsRepository.getOrCreateSettings();
    return {
      settings,
      status: this.getStatus(),
    };
  }

  async updateSettings(
    dto: UpdateNotificationSettingsDto,
    user: AuthUser,
  ): Promise<NotificationSettingsResponse> {
    const settings = await this.notificationsRepository.getOrCreateSettings();

    if (dto.enabled !== undefined) settings.enabled = dto.enabled;
    if (dto.notifyAdmins !== undefined) settings.notifyAdmins = dto.notifyAdmins;
    if (dto.recipients !== undefined) {
      settings.recipients = Array.from(
        new Set(dto.recipients.map((email) => email.trim().toLowerCase()).filter(Boolean)),
      );
    }
    if (dto.onBackupFailed !== undefined) settings.onBackupFailed = dto.onBackupFailed;
    if (dto.onRestoreFailed !== undefined) settings.onRestoreFailed = dto.onRestoreFailed;
    if (dto.onRestoreCompleted !== undefined) {
      settings.onRestoreCompleted = dto.onRestoreCompleted;
    }
    if (dto.onRetentionFailed !== undefined) {
      settings.onRetentionFailed = dto.onRetentionFailed;
    }
    if (dto.onHighSeverityAudit !== undefined) {
      settings.onHighSeverityAudit = dto.onHighSeverityAudit;
    }
    if (dto.digestFrequency !== undefined) {
      settings.digestFrequency = dto.digestFrequency;
    }

    settings.updatedBy = user.email || user.id;

    const saved = await this.notificationsRepository.saveSettings(settings);
    return {
      settings: saved,
      status: this.getStatus(),
    };
  }

  async sendTestEmail(
    user: AuthUser,
    to?: string,
  ): Promise<SendTestEmailResponse> {
    if (!this.emailProvider.isConfigured()) {
      throw new BadRequestException(
        'Resend is not configured. Set RESEND_API_KEY and RESEND_FROM in your environment.',
      );
    }

    const recipient = (to ?? user.email ?? '').trim().toLowerCase();
    if (!recipient) {
      throw new BadRequestException('A recipient email address is required.');
    }

    const rendered = buildTestEmailTemplate({
      triggeredBy: user.name ? `${user.name} (${user.email})` : user.email,
      appUrl: this.appUrl,
    });

    const result = await this.emailProvider.send({
      to: [recipient],
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return { id: result.id, to: recipient };
  }

  async notifyBackupFailed(params: BackupFailedNotification): Promise<void> {
    await this.dispatchIfEnabled('backup.failed', (s) => s.onBackupFailed, () =>
      buildBackupFailedTemplate({
        ...params,
        appUrl: this.appUrl,
      }),
    );
  }

  /** Sent under the backup-failure rule: a missing copy is a backup problem to act on. */
  async notifyBackupDegraded(params: BackupDegradedNotification): Promise<void> {
    await this.dispatchIfEnabled('backup.degraded', (s) => s.onBackupFailed, () =>
      buildBackupDegradedTemplate({
        ...params,
        appUrl: this.appUrl,
      }),
    );
  }

  async notifyRestoreFailed(params: RestoreFailedNotification): Promise<void> {
    await this.dispatchIfEnabled('restore.failed', (s) => s.onRestoreFailed, () =>
      buildRestoreFailedTemplate({
        ...params,
        appUrl: this.appUrl,
      }),
    );
  }

  async notifyRestoreCompleted(params: RestoreCompletedNotification): Promise<void> {
    await this.dispatchIfEnabled('restore.completed', (s) => s.onRestoreCompleted, () =>
      buildRestoreCompletedTemplate({
        ...params,
        appUrl: this.appUrl,
      }),
    );
  }

  async notifyRetentionFailed(params: RetentionFailedNotification): Promise<void> {
    await this.dispatchIfEnabled('retention.failed', (s) => s.onRetentionFailed, () =>
      buildRetentionFailedTemplate({
        ...params,
        appUrl: this.appUrl,
      }),
    );
  }

  async notifyHighSeverityAudit(params: HighSeverityAuditNotification): Promise<void> {
    await this.dispatchIfEnabled(
      'audit.high_severity',
      (s) => s.onHighSeverityAudit,
      () =>
        buildHighSeverityAuditTemplate({
          ...params,
          appUrl: this.appUrl,
        }),
    );
  }

  private async resolveRecipients(
    settings: NotificationSettingsEntity,
  ): Promise<string[]> {
    const emails = new Set<string>(
      (settings.recipients ?? [])
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    );

    if (settings.notifyAdmins) {
      const adminEmails = await this.notificationsRepository.findActiveAdminEmails();
      for (const email of adminEmails) {
        emails.add(email);
      }
    }

    return Array.from(emails);
  }

  private async dispatchIfEnabled(
    eventType: string,
    isRuleEnabled: (settings: NotificationSettingsEntity) => boolean,
    render: () => RenderedEmail,
  ): Promise<void> {
    try {
      if (!this.emailProvider.isConfigured()) {
        return;
      }

      const settings = await this.notificationsRepository.getOrCreateSettings();
      if (!settings.enabled || !isRuleEnabled(settings)) {
        return;
      }

      const recipients = await this.resolveRecipients(settings);
      if (recipients.length === 0) {
        this.logger.debug(
          `Skipping notification "${eventType}": no recipients configured.`,
        );
        return;
      }

      const rendered = render();
      const payload: SendEmailJobPayload = {
        eventType,
        to: recipients,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      };

      if (this.notificationsQueue) {
        await this.notificationsQueue.add(SEND_EMAIL_JOB_NAME, payload, {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: 100,
          removeOnFail: 200,
        });
      } else {
        await this.emailProvider.send(payload);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to enqueue notification "${eventType}": ${message}`,
      );
    }
  }
}
