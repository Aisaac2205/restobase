import { NotificationSettingsEntity } from '../../../database/entities/notification-settings.entity';

export interface NotificationProviderStatus {
  provider: 'resend';
  configured: boolean;
  from: string | null;
}

export interface NotificationSettingsResponse {
  settings: NotificationSettingsEntity;
  status: NotificationProviderStatus;
}

export interface SendTestEmailResponse {
  id: string;
  to: string;
}

export interface BackupFailedNotification {
  jobId: string;
  connectionName: string;
  environment: string;
  category: string;
  errorMessage: string;
}

export interface RestoreFailedNotification {
  jobId: string;
  connectionName: string;
  environment: string;
  errorMessage: string;
}

export interface RestoreCompletedNotification {
  jobId: string;
  connectionName: string;
  environment: string;
  triggeredBy: string;
}

export interface RetentionFailedNotification {
  connectionSlug: string;
  category: string;
  errorMessage: string;
}

export interface HighSeverityAuditNotification {
  action: string;
  username: string;
  resourceType: string;
  resourceId: string;
  outcome: string;
}
