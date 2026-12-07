import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The row-level trigger from 1778716800029 blocks UPDATE and DELETE on a
 * production-stamped `instance_metadata` row, but PostgreSQL TRUNCATE bypasses
 * row-level triggers. Add a statement-level BEFORE TRUNCATE trigger so a
 * non-owner DML role cannot clear the production stamp.
 */
export class BlockInstanceMetadataTruncate1778716800031 implements MigrationInterface {
  name = 'BlockInstanceMetadataTruncate1778716800031';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_instance_metadata_truncate()
      RETURNS TRIGGER AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "instance_metadata" WHERE "environment" = 'production') THEN
          RAISE EXCEPTION 'instance_metadata cannot be truncated once marked as production';
        END IF;
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS instance_metadata_no_truncate ON "instance_metadata";
      CREATE TRIGGER instance_metadata_no_truncate
      BEFORE TRUNCATE ON "instance_metadata"
      FOR EACH STATEMENT
      EXECUTE FUNCTION prevent_instance_metadata_truncate();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TRIGGER IF EXISTS instance_metadata_no_truncate ON "instance_metadata"',
    );
    await queryRunner.query('DROP FUNCTION IF EXISTS prevent_instance_metadata_truncate');
  }
}
