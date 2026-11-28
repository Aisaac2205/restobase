import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
} from 'class-validator';
import type { NotificationDigestFrequency } from '../../../database/entities/notification-settings.entity';

export class UpdateNotificationSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyAdmins?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsEmail({}, { each: true })
  recipients?: string[];

  @IsOptional()
  @IsBoolean()
  onBackupFailed?: boolean;

  @IsOptional()
  @IsBoolean()
  onRestoreFailed?: boolean;

  @IsOptional()
  @IsBoolean()
  onRestoreCompleted?: boolean;

  @IsOptional()
  @IsBoolean()
  onRetentionFailed?: boolean;

  @IsOptional()
  @IsBoolean()
  onHighSeverityAudit?: boolean;

  @IsOptional()
  @IsIn(['off', 'daily', 'weekly'])
  digestFrequency?: NotificationDigestFrequency;
}
