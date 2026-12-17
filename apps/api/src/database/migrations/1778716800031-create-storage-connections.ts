import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStorageConnections1778716800031 implements MigrationInterface {
  name = 'CreateStorageConnections1778716800031';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DO $$ BEGIN CREATE TYPE "public"."storage_connections_storagetype_enum" AS ENUM('r2', 's3', 'local'); EXCEPTION WHEN duplicate_object THEN null; END $$;`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storage_connections" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "slug" character varying(120) NOT NULL,
        "storageType" "public"."storage_connections_storagetype_enum" NOT NULL,
        "color" character varying(7) NOT NULL,
        "isDefault" boolean NOT NULL DEFAULT false,
        "isActive" boolean NOT NULL DEFAULT true,
        "endpoint" character varying,
        "region" character varying,
        "bucket" character varying,
        "forcePathStyle" boolean NOT NULL DEFAULT false,
        "accessKey" character varying,
        "secretKey" character varying,
        "localPaths" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storage_connections" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storage_connections_slug_unique" ON "storage_connections" ("slug")`,
    );
    // At most one default storage connection: among the rows where "isDefault"
    // is true, the (always true) value must be unique, so only one can exist.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storage_connections_single_default" ON "storage_connections" ("isDefault") WHERE "isDefault"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."UQ_storage_connections_single_default"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_storage_connections_slug_unique"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storage_connections"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."storage_connections_storagetype_enum"`);
  }
}
