import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ConnectionEntity } from '../../database/entities/connection.entity';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';

@Injectable()
export class StorageRepository {
  constructor(
    @InjectRepository(StorageConnectionEntity)
    private readonly repository: Repository<StorageConnectionEntity>,
  ) {}

  // Everything but the encrypted secrets: selecting them would decrypt them, and
  // they are write-only (a listing or edit screen never needs them back).
  private static readonly WITHOUT_SECRETS = {
    id: true, name: true, slug: true, storageType: true, color: true,
    isDefault: true, isActive: true, endpoint: true, region: true, bucket: true,
    forcePathStyle: true, localPaths: true, createdAt: true, updatedAt: true,
  } as const;

  findAll(): Promise<StorageConnectionEntity[]> {
    return this.repository.find({
      where: { isActive: true },
      select: StorageRepository.WITHOUT_SECRETS,
      order: { createdAt: 'ASC' },
    });
  }

  /** Full row including the decrypted secrets; for internal use (the probe), never a response. */
  findById(id: string): Promise<StorageConnectionEntity | null> {
    return this.repository.findOne({ where: { id, isActive: true } });
  }

  /**
   * Full row with secrets, soft-deleted included: a retired connection still
   * holds the dumps written to it. For the resolver only, never a response.
   */
  findForResolution(id: string): Promise<StorageConnectionEntity | null> {
    return this.repository.findOne({ where: { id } });
  }

  /** Full row with secrets of the active default connection, if any. */
  findDefaultForResolution(): Promise<StorageConnectionEntity | null> {
    return this.repository.findOne({ where: { isDefault: true, isActive: true } });
  }

  /** Full rows with secrets of every active connection; for the resolver only. */
  findActiveForResolution(): Promise<StorageConnectionEntity[]> {
    return this.repository.find({ where: { isActive: true }, order: { createdAt: 'ASC' } });
  }

  /**
   * What the UI needs to tell connections apart, soft-deleted included: a
   * backup keeps pointing at the connection it was written to. No secrets.
   */
  findLabelsByIds(
    ids: string[],
  ): Promise<Pick<StorageConnectionEntity, 'id' | 'name' | 'color' | 'storageType'>[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.repository.find({
      where: { id: In(ids) },
      select: { id: true, name: true, color: true, storageType: true },
    });
  }

  findByIdSafe(id: string): Promise<StorageConnectionEntity | null> {
    return this.repository.findOne({
      where: { id, isActive: true },
      select: StorageRepository.WITHOUT_SECRETS,
    });
  }

  // All slugs, soft-deleted rows included, so a new slug never collides with a
  // retired connection whose historical dumps still carry it.
  async findAllSlugs(): Promise<string[]> {
    const rows = await this.repository.find({ select: { slug: true } });
    return rows.map((row) => row.slug);
  }

  // A promoted default must leave exactly one default: the partial unique index
  // is the guarantee, and clearing the old default in the same transaction keeps
  // the insert from tripping it.
  create(data: Partial<StorageConnectionEntity>): Promise<StorageConnectionEntity> {
    if (!data.isDefault) {
      return this.repository.save(this.repository.create(data));
    }
    return this.repository.manager.transaction(async (manager) => {
      await manager.update(
        StorageConnectionEntity,
        { isDefault: true },
        { isDefault: false },
      );
      return manager.save(manager.create(StorageConnectionEntity, data));
    });
  }

  // Applies the already-validated changes under a row lock. Promoting this row to
  // default clears the previous default first, in the same transaction, so the
  // single-default index is never tripped. Only provided keys are written.
  update(
    id: string,
    changes: Partial<StorageConnectionEntity>,
  ): Promise<StorageConnectionEntity | 'missing'> {
    return this.repository.manager.transaction(async (manager) => {
      const found = await manager.findOne(StorageConnectionEntity, {
        where: { id, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!found) return 'missing';
      if (changes.isDefault === true) {
        await manager.update(StorageConnectionEntity, { isDefault: true }, { isDefault: false });
      }
      const clean = Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined),
      );
      return manager.save(Object.assign(found, clean));
    });
  }

  // Soft delete: the slug stays (historical dumps still carry it) but the row is
  // dropped from listings. `isDefault` is cleared too, so a retired row never
  // holds the single-default slot nor blocks a new default. Refused while active
  // connections send their dumps here; the row lock is what makes the check safe
  // against a concurrent assignment (ConnectionsRepository.lockActiveStorage).
  softDelete(id: string): Promise<StorageConnectionEntity | 'missing' | { usedBy: string[] }> {
    return this.repository.manager.transaction(async (manager) => {
      const found = await manager.findOne(StorageConnectionEntity, {
        where: { id, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!found) return 'missing';
      const users = await manager.find(ConnectionEntity, {
        where: { storageConnectionId: id, isActive: true },
        select: { id: true, name: true },
        order: { name: 'ASC' },
      });
      if (users.length > 0) return { usedBy: users.map((user) => user.name) };
      return manager.save(Object.assign(found, { isActive: false, isDefault: false }));
    });
  }
}
