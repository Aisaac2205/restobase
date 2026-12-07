import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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
}
