import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export type NotificationDigestFrequency = 'off' | 'daily' | 'weekly';

export const DEFAULT_NOTIFICATION_SETTINGS_ID = 'default';

@Entity('notification_settings')
export class NotificationSettingsEntity {
  @PrimaryColumn({ type: 'varchar', length: 32, default: DEFAULT_NOTIFICATION_SETTINGS_ID })
  id!: string;

  @Column({ default: true })
  enabled!: boolean;

  @Column({ default: true })
  notifyAdmins!: boolean;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  recipients!: string[];

  @Column({ default: true })
  onBackupFailed!: boolean;

  @Column({ default: true })
  onRestoreFailed!: boolean;

  @Column({ default: false })
  onRestoreCompleted!: boolean;

  @Column({ default: true })
  onRetentionFailed!: boolean;

  @Column({ default: false })
  onHighSeverityAudit!: boolean;

  @Column({ type: 'varchar', length: 16, default: 'off' })
  digestFrequency!: NotificationDigestFrequency;

  @Column({ type: 'varchar', nullable: true })
  updatedBy!: string | null;

  @UpdateDateColumn()
  updatedAt!: Date;
}
