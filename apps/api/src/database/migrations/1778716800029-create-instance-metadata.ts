import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Stores the canonical environment classification of this PostgreSQL database
 * so a local `NODE_ENV=development` process cannot silently boot against a
 * database that has ever served `NODE_ENV=production`.
 *
 * Once stamped as `'production'`, the row cannot be deleted or downgraded to
 * `'development'`/`'test'` without DDL owner privileges.
 */
export class CreateInstanceMetadata1778716800029 implements MigrationInterface {
  name = 'CreateInstanceMetadata1778716800029';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "instance_metadata" (
        "id" character varying(32) NOT NULL DEFAULT 'default',
        "environment" character varying(16) NOT NULL,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_instance_metadata_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_instance_metadata_singleton" CHECK ("id" = 'default'),
        CONSTRAINT "CHK_instance_metadata_environment" CHECK (
          "environment" IN ('production', 'development', 'test')
        )
      )
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_instance_production_downgrade()
      RETURNS TRIGGER AS $$
      BEGIN
        IF OLD."environment" = 'production' THEN
          IF TG_OP = 'DELETE' OR NEW."environment" <> 'production' THEN
            RAISE EXCEPTION 'instance_metadata cannot be downgraded or deleted once marked as production';
          END IF;
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS instance_metadata_lock_production ON "instance_metadata";
      CREATE TRIGGER instance_metadata_lock_production
      BEFORE UPDATE OR DELETE ON "instance_metadata"
      FOR EACH ROW
      EXECUTE FUNCTION prevent_instance_production_downgrade();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS instance_metadata_lock_production ON "instance_metadata"`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS prevent_instance_production_downgrade`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "instance_metadata"`);
  }
}
