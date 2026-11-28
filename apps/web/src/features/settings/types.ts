export type NotificationDigestFrequency = "off" | "daily" | "weekly";

export interface NotificationSettings {
  id: string;
  enabled: boolean;
  notifyAdmins: boolean;
  recipients: string[];
  onBackupFailed: boolean;
  onRestoreFailed: boolean;
  onRestoreCompleted: boolean;
  onRetentionFailed: boolean;
  onHighSeverityAudit: boolean;
  digestFrequency: NotificationDigestFrequency;
  updatedBy: string | null;
  updatedAt: string;
}

export interface NotificationProviderStatus {
  provider: "resend";
  configured: boolean;
  from: string | null;
}

export interface NotificationSettingsResponse {
  settings: NotificationSettings;
  status: NotificationProviderStatus;
}

export interface UpdateNotificationSettingsInput {
  enabled?: boolean;
  notifyAdmins?: boolean;
  recipients?: string[];
  onBackupFailed?: boolean;
  onRestoreFailed?: boolean;
  onRestoreCompleted?: boolean;
  onRetentionFailed?: boolean;
  onHighSeverityAudit?: boolean;
  digestFrequency?: NotificationDigestFrequency;
}
