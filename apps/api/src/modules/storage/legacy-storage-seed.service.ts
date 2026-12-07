import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { BackupJobEntity } from '../../database/entities/backup-job.entity';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { resolveUniqueSlug, slugify } from '../../common/utils/slugify';

export const LEGACY_STORAGE_NAME = 'R2 (legacy)';
/** Amber, from the UI palette: tells the legacy connection apart at a glance. */
export const LEGACY_STORAGE_COLOR = '#f59e0b';
/** Serializes the seed across API and worker replicas booting at once. */
const SEED_LOCK_KEY = 'storage:legacy-seed';

interface LegacyR2Config {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  forcePathStyle: boolean;
}

/**
 * Moves an install configured through the `R2_*` variables onto storage
 * connections without losing access to its existing dumps:
 *
 * 1. Creates `R2 (legacy)` from the `R2_*` configuration (secrets encrypted by
 *    the entity), made the default when there is none yet.
 * 2. Backfills every backup job without a storage connection with that
 *    connection's concrete id, never a pointer to "the current default".
 *
 * It runs on every boot and does nothing once there is no job left to backfill
 * and a connection exists. An active R2 connection on the same endpoint and
 * bucket is reused, so a restart never creates a duplicate.
 */
@Injectable()
export class LegacyStorageSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LegacyStorageSeedService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const legacy = this.legacyConfig();
    if (!legacy) {
      this.logger.log('R2_* not configured; skipping the legacy storage seed');
      return;
    }
    try {
      await this.dataSource.transaction((manager) => this.seed(manager, legacy));
    } catch (error) {
      // A failed seed must not stop the boot: unbackfilled jobs keep resolving
      // through the R2_* configuration until the next boot retries.
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Legacy storage seed failed: ${message}`);
    }
  }

  async seed(manager: EntityManager, legacy: LegacyR2Config): Promise<void> {
    // Released at commit; a replica that waited re-checks and finds nothing to do.
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [SEED_LOCK_KEY]);

    const hasConnections = (await manager.count(StorageConnectionEntity)) > 0;
    const hasUnpinnedJobs = await manager.exists(BackupJobEntity, {
      where: { storageConnectionId: IsNull() },
    });
    if (hasConnections && !hasUnpinnedJobs) return;

    const connection =
      (await manager.findOne(StorageConnectionEntity, {
        where: {
          storageType: StorageType.R2,
          endpoint: legacy.endpoint,
          bucket: legacy.bucket,
          isActive: true,
        },
        select: { id: true },
      })) ?? (await this.createLegacyConnection(manager, legacy));

    const result = await manager.update(
      BackupJobEntity,
      { storageConnectionId: IsNull() },
      { storageConnectionId: connection.id },
    );
    this.logger.log(
      `Pinned ${result.affected ?? 0} backup job(s) to storage connection ${connection.id}`,
    );
  }

  private async createLegacyConnection(
    manager: EntityManager,
    legacy: LegacyR2Config,
  ): Promise<Pick<StorageConnectionEntity, 'id'>> {
    // Soft-deleted slugs stay reserved: historical dumps may still carry them.
    const slugs = await manager.find(StorageConnectionEntity, { select: { slug: true } });
    const hasDefault = await manager.exists(StorageConnectionEntity, {
      where: { isDefault: true },
    });
    const saved = await manager.save(
      manager.create(StorageConnectionEntity, {
        name: LEGACY_STORAGE_NAME,
        slug: resolveUniqueSlug(slugify(LEGACY_STORAGE_NAME), new Set(slugs.map((s) => s.slug))),
        storageType: StorageType.R2,
        color: LEGACY_STORAGE_COLOR,
        isDefault: !hasDefault,
        endpoint: legacy.endpoint,
        region: null,
        bucket: legacy.bucket,
        forcePathStyle: legacy.forcePathStyle,
        accessKey: legacy.accessKey,
        secretKey: legacy.secretKey,
        localPaths: null,
      }),
    );
    this.logger.log(`Created storage connection "${LEGACY_STORAGE_NAME}" from R2_*`);
    return saved;
  }

  /** The `R2_*` configuration, or null when any required part is missing. */
  private legacyConfig(): LegacyR2Config | null {
    const endpoint = this.config.get<string>('r2.endpoint');
    const bucket = this.config.get<string>('r2.bucket');
    const accessKey = this.config.get<string>('r2.accessKey');
    const secretKey = this.config.get<string>('r2.secretKey');
    if (!endpoint || !bucket || !accessKey || !secretKey) return null;
    return {
      endpoint,
      bucket,
      accessKey,
      secretKey,
      forcePathStyle: this.config.get<boolean>('r2.forcePathStyle', false),
    };
  }
}
