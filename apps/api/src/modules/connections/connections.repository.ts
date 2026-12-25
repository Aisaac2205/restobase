import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { buildConnectionAad, decrypt, encrypt } from '../../common/utils/encryption';
import { ConnectionEntity } from '../../database/entities/connection.entity';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { DbTypeEnum } from '../../database/enums/db-type.enum';
import { Environment } from '../../database/enums/environment.enum';

type RestoreSafeMutation = ConnectionEntity | 'missing' | 'leased';

function normalizeHostForLookup(host: string): string {
  return host.trim().replace(/\.+$/, '').toLowerCase();
}

/**
 * The entity column holds the ciphertext: a `ConnectionEntity` loaded outside
 * this repository must go through here before its password can be used.
 */
export function decryptConnectionPassword(entity: ConnectionEntity | null): ConnectionEntity | null {
  if (!entity || entity.password === undefined) return entity;
  entity.password = decrypt(entity.password, buildConnectionAad(entity));
  return entity;
}

@Injectable()
export class ConnectionsRepository {
  constructor(
    @InjectRepository(ConnectionEntity)
    private readonly repository: Repository<ConnectionEntity>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  private static readonly WITHOUT_PASSWORD = {
    id: true, name: true, slug: true, environment: true, dbType: true,
    host: true, port: true, database: true, username: true, storageConnectionId: true,
    isActive: true, createdAt: true, updatedAt: true,
  } as const;

  findAll(): Promise<ConnectionEntity[]> {
    return this.repository.find({
      where: { isActive: true },
      select: ConnectionsRepository.WITHOUT_PASSWORD,
    });
  }

  async findById(id: string): Promise<ConnectionEntity | null> {
    const entity = await this.repository.findOne({ where: { id, isActive: true } });
    return decryptConnectionPassword(entity);
  }

  findByIdSafe(id: string): Promise<ConnectionEntity | null> {
    return this.repository.findOne({
      where: { id, isActive: true },
      select: ConnectionsRepository.WITHOUT_PASSWORD,
    });
  }

  /** Active connection on the same physical target; host compared trimmed, without trailing dot, case-insensitive. */
  findActiveByTarget(
    target: { dbType: DbTypeEnum; host: string; port: number; database: string },
    excludeId?: string,
  ): Promise<ConnectionEntity | null> {
    const query = this.repository
      .createQueryBuilder('c')
      .select(['c.id', 'c.name'])
      .where('c.isActive = true')
      .andWhere('c.dbType = :dbType', { dbType: target.dbType })
      .andWhere("rtrim(lower(trim(c.host)), '.') = :host", {
        host: normalizeHostForLookup(target.host),
      })
      .andWhere('c.port = :port', { port: target.port });
    if (target.dbType === DbTypeEnum.MYSQL) {
      query.andWhere('lower(c.database) = lower(:database)', { database: target.database });
    } else {
      query.andWhere('c.database = :database', { database: target.database });
    }
    if (excludeId !== undefined) {
      query.andWhere('c.id <> :excludeId::uuid', { excludeId });
    }
    return query.getOne();
  }

  /** Active PROD connections of an engine, with the credentials to reach them. */
  async findActiveProd(dbType: DbTypeEnum): Promise<ConnectionEntity[]> {
    const rows = await this.repository.find({
      where: { environment: Environment.PROD, dbType, isActive: true },
    });
    return rows.map((row) => decryptConnectionPassword(row) as ConnectionEntity);
  }

  /** Written outside `update()`: a PROD connection is immutable for the API, and this is not an edit by a user. */
  async saveServerFingerprint(id: string, serverFingerprint: string): Promise<void> {
    await this.repository.update({ id }, { serverFingerprint });
  }

  async findBySlug(slug: string): Promise<ConnectionEntity | null> {
    const entity = await this.repository.findOne({ where: { slug, isActive: true } });
    return decryptConnectionPassword(entity);
  }

  findByEnvironment(environment: Environment): Promise<ConnectionEntity[]> {
    return this.repository.find({
      where: { environment, isActive: true },
      select: ConnectionsRepository.WITHOUT_PASSWORD,
    });
  }

  findByIds(ids: string[]): Promise<ConnectionEntity[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.repository.find({
      where: { id: In(ids), isActive: true },
      select: ConnectionsRepository.WITHOUT_PASSWORD,
    });
  }

  // Returns slugs from ALL rows (including inactive/soft-deleted) so newly
  // generated slugs do not collide with retired connections.
  async findAllSlugs(): Promise<string[]> {
    const rows = await this.repository.find({ select: { slug: true } });
    return rows.map((r) => r.slug);
  }

  async create(data: Partial<ConnectionEntity>): Promise<ConnectionEntity | 'storage-missing'> {
    const entity = this.repository.create({
      ...data,
      id: data.id ?? randomUUID(),
      dbType: data.dbType ?? DbTypeEnum.POSTGRES,
    });
    if (entity.password !== undefined) {
      entity.password = encrypt(entity.password, buildConnectionAad(entity));
    }
    const { storageConnectionId } = entity;
    if (!storageConnectionId) return this.repository.save(entity);
    return this.dataSource.transaction(async (manager) => {
      if (!(await this.lockActiveStorage(manager, storageConnectionId))) return 'storage-missing';
      return manager.save(entity);
    });
  }

  /** Changes only where new dumps go; the row's credentials and target are never read or written. */
  setStorage(
    id: string,
    storageConnectionId: string | null,
  ): Promise<'updated' | 'missing' | 'storage-missing'> {
    return this.dataSource.transaction(async (manager) => {
      if (storageConnectionId && !(await this.lockActiveStorage(manager, storageConnectionId))) {
        return 'storage-missing';
      }
      const { affected } = await manager.update(
        ConnectionEntity,
        { id, isActive: true },
        { storageConnectionId },
      );
      return affected ? 'updated' : 'missing';
    });
  }

  update(
    id: string,
    data: Partial<ConnectionEntity>,
  ): Promise<RestoreSafeMutation> {
    return this.dataSource.transaction(async (manager) => {
      const connection = await this.lockAndCheckLease(manager, id);
      if (connection === 'missing' || connection === 'leased') return connection;
      // Decrypt with the current row's AAD before mutating fields, then
      // re-encrypt under the updated row's AAD so transplanted ciphertexts fail.
      const plaintextPassword =
        data.password !== undefined
          ? data.password
          : decrypt(connection.password, buildConnectionAad(connection));
      const changes = Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined),
      );
      Object.assign(connection, changes);
      connection.password = encrypt(plaintextPassword, buildConnectionAad(connection));
      return manager.save(connection);
    });
  }

  softDelete(id: string): Promise<RestoreSafeMutation> {
    return this.dataSource.transaction(async (manager) => {
      const connection = await this.lockAndCheckLease(manager, id);
      if (connection === 'missing' || connection === 'leased') return connection;
      connection.isActive = false;
      return manager.save(connection);
    });
  }

  // Held until the assignment commits. StorageRepository.softDelete takes the
  // same row's write lock before looking for connections that use it, so a
  // storage can never be deleted while a connection is being pointed at it.
  private async lockActiveStorage(manager: EntityManager, id: string): Promise<boolean> {
    const storage = await manager.findOne(StorageConnectionEntity, {
      where: { id, isActive: true },
      select: { id: true },
      lock: { mode: 'pessimistic_read' },
    });
    return storage !== null;
  }

  private async lockAndCheckLease(
    manager: EntityManager,
    id: string,
  ): Promise<RestoreSafeMutation> {
    const connection = await manager.findOne(ConnectionEntity, {
      where: { id, isActive: true },
      lock: { mode: 'pessimistic_write' },
    });
    if (!connection) return 'missing';

    const leases = await manager.query<{ targetConnectionId: string }[]>(
      `SELECT "targetConnectionId"
       FROM restore_leases
       WHERE "targetConnectionId" = $1::uuid
         AND "expiresAt" > CURRENT_TIMESTAMP`,
      [id],
    );

    return leases.length > 0 ? 'leased' : connection;
  }
}
