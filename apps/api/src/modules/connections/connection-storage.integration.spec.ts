import { DataSource } from 'typeorm';
import { ConnectionEntity } from '../../database/entities/connection.entity';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { CreateStorageConnections1778716800031 } from '../../database/migrations/1778716800031-create-storage-connections';
import { AddStorageConnectionToConnections1778716800035 } from '../../database/migrations/1778716800035-add-storage-connection-to-connections';
import { StorageRepository } from '../storage/storage.repository';
import { ConnectionsRepository } from './connections.repository';

// Shares the variable and the empty local database of the restore lease spec.
const databaseUrl = process.env.RESTORE_LEASE_TEST_DATABASE_URL;
if (databaseUrl && !databaseUrl.endsWith('@localhost:5434/testdb')) {
  throw new Error('RESTORE_LEASE_TEST_DATABASE_URL must target the local test database');
}
const integration = databaseUrl ? describe : describe.skip;

integration('storage assignment PostgreSQL integration', () => {
  const CONNECTION = '00000000-0000-0000-0000-000000000001';
  const STORAGE = '00000000-0000-0000-0000-00000000000a';
  const dataSource = new DataSource({
    type: 'postgres',
    url: databaseUrl,
    entities: [ConnectionEntity, StorageConnectionEntity],
  });
  const storageMigration = new CreateStorageConnections1778716800031();
  const migration = new AddStorageConnectionToConnections1778716800035();
  let connections: ConnectionsRepository;
  let storages: StorageRepository;
  let created = false;

  const assignedStorage = async () =>
    (await connections.findByIdSafe(CONNECTION))?.storageConnectionId;

  beforeAll(async () => {
    await dataSource.initialize();
    const runner = dataSource.createQueryRunner();
    try {
      const [{ name }] = await runner.query("SELECT to_regclass('public.connections') AS name");
      if (name) throw new Error('This test requires an empty local test database');
      created = true;
      await runner.query(`CREATE TABLE connections (
        id uuid PRIMARY KEY, name varchar NOT NULL, slug varchar NOT NULL,
        environment varchar NOT NULL, "dbType" varchar NOT NULL, host varchar NOT NULL,
        port integer NOT NULL, database varchar NOT NULL, username varchar NOT NULL,
        password varchar NOT NULL, "serverFingerprint" varchar,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now()
      )`);
      await storageMigration.up(runner);
      await migration.up(runner);
    } finally {
      await runner.release();
    }
    connections = new ConnectionsRepository(dataSource.getRepository(ConnectionEntity), dataSource);
    storages = new StorageRepository(dataSource.getRepository(StorageConnectionEntity));
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM connections');
    await dataSource.query('DELETE FROM storage_connections');
    await dataSource.query(
      `INSERT INTO storage_connections (id, name, slug, "storageType", color)
       VALUES ($1, 'NAS', 'nas', 'local', '#8b5cf6')`,
      [STORAGE],
    );
    await dataSource.query(
      `INSERT INTO connections (id, name, slug, environment, "dbType", host, port, database, username, password)
       VALUES ($1, 'Billing', 'billing', 'prod', 'postgres', 'db', 5432, 'billing', 'u', 'ciphertext')`,
      [CONNECTION],
    );
  });

  afterAll(async () => {
    if (!dataSource.isInitialized) return;
    if (created) {
      const runner = dataSource.createQueryRunner();
      await migration.down(runner);
      await runner.query('DROP TABLE connections');
      await storageMigration.down(runner);
      await runner.release();
    }
    await dataSource.destroy();
  });

  it('assigns a storage, blocks its delete while in use, and allows it once released', async () => {
    expect(await assignedStorage()).toBeNull();
    expect(await connections.setStorage(CONNECTION, STORAGE)).toBe('updated');
    expect(await assignedStorage()).toBe(STORAGE);
    expect(await storages.softDelete(STORAGE)).toEqual({ usedBy: ['Billing'] });

    expect(await connections.setStorage(CONNECTION, null)).toBe('updated');
    expect(await storages.softDelete(STORAGE)).toMatchObject({ isActive: false });
    expect(await connections.setStorage(CONNECTION, STORAGE)).toBe('storage-missing');
  });

  it('a deleted connection no longer holds its storage', async () => {
    await connections.setStorage(CONNECTION, STORAGE);
    await dataSource.query('UPDATE connections SET "isActive" = false');

    expect(await storages.softDelete(STORAGE)).toMatchObject({ isActive: false });
  });

  it('an assignment waits for a delete in progress and then refuses the storage', async () => {
    const deleting = dataSource.createQueryRunner();
    await deleting.startTransaction();
    try {
      await deleting.query('UPDATE storage_connections SET "isActive" = false WHERE id = $1', [STORAGE]);
      const assignment = connections.setStorage(CONNECTION, STORAGE);
      const first = await Promise.race([
        assignment,
        new Promise((resolve) => setTimeout(() => resolve('waiting'), 200)),
      ]);
      expect(first).toBe('waiting');
      await deleting.commitTransaction();
      expect(await assignment).toBe('storage-missing');
    } finally {
      if (deleting.isTransactionActive) await deleting.rollbackTransaction();
      await deleting.release();
    }
    expect(await assignedStorage()).toBeNull();
  });
});
