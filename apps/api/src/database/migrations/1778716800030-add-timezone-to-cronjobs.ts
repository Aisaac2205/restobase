import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Gives every cronjob its own IANA time zone and turns its timestamps into
 * `timestamptz`.
 *
 * Existing rows become `UTC`. The old `timestamp` values carry no zone: the
 * driver wrote them in the server process zone, which deployments run as UTC,
 * so they are read as UTC here. Running the API with another `TZ` before this
 * migration would shift every converted value by that offset.
 */
export class AddTimezoneToCronjobs1778716800030 implements MigrationInterface {
  name = 'AddTimezoneToCronjobs1778716800030';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cronjobs" ADD COLUMN IF NOT EXISTS "timeZone" character varying(64) NOT NULL DEFAULT 'UTC'`,
    );

    for (const column of ['lastRunAt', 'nextRunAt', 'createdAt', 'updatedAt']) {
      await queryRunner.query(
        `ALTER TABLE "cronjobs" ALTER COLUMN "${column}" TYPE timestamptz USING "${column}" AT TIME ZONE 'UTC'`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['lastRunAt', 'nextRunAt', 'createdAt', 'updatedAt']) {
      await queryRunner.query(
        `ALTER TABLE "cronjobs" ALTER COLUMN "${column}" TYPE timestamp USING "${column}" AT TIME ZONE 'UTC'`,
      );
    }
    await queryRunner.query(`ALTER TABLE "cronjobs" DROP COLUMN IF EXISTS "timeZone"`);
  }
}
