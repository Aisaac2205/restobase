import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Records where each dump landed on a storage that keeps several copies (a
 * local storage with 1–3 paths): one `{ index, path, success, error? }` per
 * path. Nullable: single-copy storages and older jobs have nothing to record.
 */
export class AddStorageReplicasToBackupJobs1778716800034 implements MigrationInterface {
  name = 'AddStorageReplicasToBackupJobs1778716800034';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "backup_jobs" ADD COLUMN IF NOT EXISTS "storageReplicas" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "backup_jobs" DROP COLUMN IF EXISTS "storageReplicas"`);
  }
}
