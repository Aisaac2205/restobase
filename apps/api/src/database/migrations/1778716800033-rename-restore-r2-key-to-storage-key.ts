import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A restore's dump key is no longer an R2 key: `restore_jobs.r2Key` becomes
 * `storageKey`, and the restore records the storage connection it read from.
 * Nullable: restores of a backup take it from the backup, and restores from
 * before storage connections read through R2_*. Same RESTRICT foreign key as
 * `backup_jobs` (storage connections are only ever soft-deleted).
 */
export class RenameRestoreR2KeyToStorageKey1778716800033 implements MigrationInterface {
  name = 'RenameRestoreR2KeyToStorageKey1778716800033';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('restore_jobs', 'r2Key')) {
      await queryRunner.query(`ALTER TABLE "restore_jobs" RENAME COLUMN "r2Key" TO "storageKey"`);
    }
    await queryRunner.query(
      `ALTER TABLE "restore_jobs" ADD COLUMN IF NOT EXISTS "storageConnectionId" uuid`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "restore_jobs" ADD CONSTRAINT "FK_restore_jobs_storage_connection"
          FOREIGN KEY ("storageConnectionId") REFERENCES "storage_connections" ("id") ON DELETE RESTRICT;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "restore_jobs" DROP CONSTRAINT IF EXISTS "FK_restore_jobs_storage_connection"`,
    );
    await queryRunner.query(`ALTER TABLE "restore_jobs" DROP COLUMN IF EXISTS "storageConnectionId"`);
    if (await queryRunner.hasColumn('restore_jobs', 'storageKey')) {
      await queryRunner.query(`ALTER TABLE "restore_jobs" RENAME COLUMN "storageKey" TO "r2Key"`);
    }
  }
}
