import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Every completed backup with a file must say which storage connection holds it.
 *
 * Backups from before storage connections were written through the `R2_*`
 * variables, and the 1.x releases from 1.62.0 pin them to a connection at boot.
 * This version no longer reads `R2_*`, so a backup still unpinned here could
 * never be downloaded or restored again: `up()` aborts and says how to pin it.
 *
 * The column stays nullable on purpose. A failed job also carries a `fileKey`
 * (it is assigned up front) but has no dump to lose, so it must not block the
 * upgrade.
 */
export class RequireStorageOnCompletedBackups1778716800036 implements MigrationInterface {
  name = 'RequireStorageOnCompletedBackups1778716800036';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [{ count }]: Array<{ count: number }> = await queryRunner.query(`
      SELECT count(*)::int AS count
      FROM "backup_jobs"
      WHERE "status" = 'completed' AND "fileKey" IS NOT NULL AND "storageConnectionId" IS NULL
    `);

    if (count > 0) {
      throw new Error(
        `Cannot upgrade: ${count} completed backup(s) have no storage connection, and this version no longer reads the R2_* variables. ` +
          'Nothing was changed. Go back to the latest 1.x release (1.62.0 or later), start it once with R2_* set so it links them to the "R2 (legacy)" storage, then upgrade again.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE "backup_jobs" ADD CONSTRAINT "CHK_backup_jobs_completed_storage"
      CHECK ("status" <> 'completed' OR "fileKey" IS NULL OR "storageConnectionId" IS NOT NULL)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "backup_jobs" DROP CONSTRAINT IF EXISTS "CHK_backup_jobs_completed_storage"',
    );
  }
}
