import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets a connection choose where its dumps go. Null means "the default storage
 * connection", so existing connections keep behaving as before. Storage
 * connections are only ever soft-deleted, and the API refuses that while a
 * connection uses one; the RESTRICT foreign key guards against a hard delete.
 */
export class AddStorageConnectionToConnections1778716800035 implements MigrationInterface {
  name = 'AddStorageConnectionToConnections1778716800035';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "connections" ADD COLUMN IF NOT EXISTS "storageConnectionId" uuid`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "connections" ADD CONSTRAINT "FK_connections_storage_connection"
          FOREIGN KEY ("storageConnectionId") REFERENCES "storage_connections" ("id") ON DELETE RESTRICT;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "connections" DROP CONSTRAINT IF EXISTS "FK_connections_storage_connection"`,
    );
    await queryRunner.query(`ALTER TABLE "connections" DROP COLUMN IF EXISTS "storageConnectionId"`);
  }
}
