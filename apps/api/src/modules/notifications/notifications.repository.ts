import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DEFAULT_NOTIFICATION_SETTINGS_ID,
  NotificationSettingsEntity,
} from '../../database/entities/notification-settings.entity';
import { parseRoles } from '../../common/authorization/permissions';

interface AdminUserRow {
  email: string;
  role: string | null;
  banned: boolean | null;
}

@Injectable()
export class NotificationsRepository {
  private readonly logger = new Logger(NotificationsRepository.name);

  constructor(
    @InjectRepository(NotificationSettingsEntity)
    private readonly repository: Repository<NotificationSettingsEntity>,
  ) {}

  async getOrCreateSettings(): Promise<NotificationSettingsEntity> {
    const existing = await this.repository.findOne({
      where: { id: DEFAULT_NOTIFICATION_SETTINGS_ID },
    });
    if (existing) {
      return existing;
    }

    await this.repository
      .createQueryBuilder()
      .insert()
      .into(NotificationSettingsEntity)
      .values({
        id: DEFAULT_NOTIFICATION_SETTINGS_ID,
        enabled: true,
        notifyAdmins: true,
        recipients: [],
        onBackupFailed: true,
        onRestoreFailed: true,
        onRestoreCompleted: false,
        onRetentionFailed: true,
        onHighSeverityAudit: false,
        digestFrequency: 'off',
        updatedBy: null,
      })
      .orIgnore()
      .execute();

    return this.repository.findOneOrFail({
      where: { id: DEFAULT_NOTIFICATION_SETTINGS_ID },
    });
  }

  async saveSettings(
    settings: NotificationSettingsEntity,
  ): Promise<NotificationSettingsEntity> {
    return this.repository.save(settings);
  }

  async findActiveAdminEmails(): Promise<string[]> {
    try {
      const rows = await this.repository.manager.query<AdminUserRow[]>(
        `SELECT email, role, banned FROM "user" WHERE email IS NOT NULL`,
      );
      return rows
        .filter((row) => !row.banned && parseRoles(row.role ?? undefined).includes('admin'))
        .map((row) => row.email.trim().toLowerCase())
        .filter((email) => email.length > 0);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not query admin emails for notifications: ${message}`);
      return [];
    }
  }
}
