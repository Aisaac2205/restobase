import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNotificationSettings1778716800028 implements MigrationInterface {
  name = 'CreateNotificationSettings1778716800028';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "notification_settings" (
        "id" character varying(32) NOT NULL DEFAULT 'default',
        "enabled" boolean NOT NULL DEFAULT true,
        "notifyAdmins" boolean NOT NULL DEFAULT true,
        "recipients" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "onBackupFailed" boolean NOT NULL DEFAULT true,
        "onRestoreFailed" boolean NOT NULL DEFAULT true,
        "onRestoreCompleted" boolean NOT NULL DEFAULT false,
        "onRetentionFailed" boolean NOT NULL DEFAULT true,
        "onHighSeverityAudit" boolean NOT NULL DEFAULT false,
        "digestFrequency" character varying(16) NOT NULL DEFAULT 'off',
        "updatedBy" character varying,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notification_settings_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      INSERT INTO "notification_settings" ("id")
      VALUES ('default')
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "notification_settings"`);
  }
}
