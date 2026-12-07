import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pins every backup job to the storage connection its dump was written to.
 * Nullable: jobs from before storage connections existed are backfilled at boot
 * with the seeded `R2 (legacy)` connection, and stay null only when there is no
 * R2 configuration to seed it from. Storage connections are only ever
 * soft-deleted, so the RESTRICT foreign key never blocks a normal delete; it
 * guards against a hard delete orphaning the dumps.
 */
export class AddStorageConnectionToBackupJobs1778716800032 implements MigrationInterface {
  name = 'AddStorageConnectionToBackupJobs1778716800032';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "backup_jobs" ADD COLUMN IF NOT EXISTS "storageConnectionId" uuid`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "backup_jobs" ADD CONSTRAINT "FK_backup_jobs_storage_connection"
          FOREIGN KEY ("storageConnectionId") REFERENCES "storage_connections" ("id") ON DELETE RESTRICT;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_backup_jobs_storage_connection" ON "backup_jobs" ("storageConnectionId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_backup_jobs_storage_connection"`);
    await queryRunner.query(
      `ALTER TABLE "backup_jobs" DROP CONSTRAINT IF EXISTS "FK_backup_jobs_storage_connection"`,
    );
    await queryRunner.query(`ALTER TABLE "backup_jobs" DROP COLUMN IF EXISTS "storageConnectionId"`);
  }
}
