import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { S3StorageProvider } from './s3-storage.provider';
import type { StorageProvider } from '../backup/storage-provider.interface';
import { StorageRepository } from './storage.repository';
import { readLegacyR2Config } from './legacy-r2-config';
import { LocalStorageProvider } from './local-storage.provider';
import { StorageResolutionError } from './storage-resolution.error';
import { signDownloadToken } from './download-token';

export { StorageResolutionError };

/** A provider together with the connection it was built for. */
export interface ResolvedStorage {
  storageConnectionId: string;
  provider: StorageProvider;
}

/** What the UI shows to tell a storage connection apart. */
export interface StorageLabel {
  name: string;
  color: string;
  storageType: StorageType;
}

/** A readable connection with what the UI needs to tell it apart. */
export interface ListedStorage extends ResolvedStorage {
  name: string;
  color: string;
}

interface CacheEntry {
  /** The row's `updatedAt` when the provider was built; a newer one rebuilds it. */
  version: number;
  provider: StorageProvider;
}

const LEGACY_KEY = 'legacy:r2-env';

/**
 * A local dump's download link, relative to the API root (the web resolves it
 * against its API base URL). The token alone authorizes it: one key of one
 * connection, until it expires.
 */
export function localDownloadPath(
  storageConnectionId: string,
  key: string,
  expiresInSeconds: number,
): string {
  const token = signDownloadToken({
    storageConnectionId,
    key,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  });
  return `downloads/dump?token=${encodeURIComponent(token)}`;
}

/**
 * Turns a storage connection into the provider that reads and writes its dumps.
 *
 * - A job resolves the connection it was pinned to, soft-deleted or not, never
 *   whichever is the default now.
 * - A new backup resolves the storage its database was assigned, or else the
 *   default; with none it fails loudly instead of picking a target on its own.
 * - A job with no connection (it predates them and nothing could be seeded)
 *   falls back to the `R2_*` configuration when it exists.
 *
 * Providers are cached per connection and rebuilt when its row's `updatedAt`
 * moves. The row is read on every resolve, so an edit made through another
 * replica (API or worker) is picked up without any cross-process signal.
 */
@Injectable()
export class StorageResolver {
  private readonly logger = new Logger(StorageResolver.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly repository: StorageRepository,
    private readonly config: ConfigService,
  ) {}

  async resolve(storageConnectionId: string | null): Promise<StorageProvider> {
    if (storageConnectionId === null) return this.resolveLegacy();
    const connection = await this.repository.findForResolution(storageConnectionId);
    if (!connection) {
      throw new StorageResolutionError(
        `La conexión de almacenamiento "${storageConnectionId}" no existe.`,
      );
    }
    return this.providerFor(connection);
  }

  /**
   * The storage a new backup is pinned to: the one its database was assigned
   * while that is active, else the default. A storage in use cannot be deleted,
   * so the fallback only covers a row edited by hand.
   */
  async idForNewBackup(assignedId: string | null | undefined): Promise<string> {
    if (assignedId) {
      const assigned = await this.repository.findByIdSafe(assignedId);
      if (assigned) return assigned.id;
      this.logger.warn(`Assigned storage "${assignedId}" is not active; using the default one.`);
    }
    return (await this.resolveDefault()).storageConnectionId;
  }

  async resolveDefault(): Promise<ListedStorage> {
    const connection = await this.repository.findDefaultForResolution();
    if (!connection) {
      throw new StorageResolutionError('No hay almacenamiento predeterminado configurado.');
    }
    return {
      storageConnectionId: connection.id,
      name: connection.name,
      color: connection.color,
      provider: this.providerFor(connection),
    };
  }

  /** The label of each given connection, retired ones included, keyed by id. */
  async labelsFor(storageConnectionIds: string[]): Promise<Map<string, StorageLabel>> {
    const rows = await this.repository.findLabelsByIds([...new Set(storageConnectionIds)]);
    return new Map(
      rows.map((row) => [row.id, { name: row.name, color: row.color, storageType: row.storageType }]),
    );
  }

  /** Every active connection, for listings that span all of them. */
  async resolveActive(): Promise<ListedStorage[]> {
    const connections = await this.repository.findActiveForResolution();
    return connections.map((connection) => ({
      storageConnectionId: connection.id,
      name: connection.name,
      color: connection.color,
      provider: this.providerFor(connection),
    }));
  }

  private providerFor(connection: StorageConnectionEntity): StorageProvider {
    const version = connection.updatedAt.getTime();
    const cached = this.cache.get(connection.id);
    if (cached && cached.version === version) return cached.provider;

    const provider = this.build(connection);
    this.cache.set(connection.id, { version, provider });
    return provider;
  }

  private build(connection: StorageConnectionEntity): StorageProvider {
    if (connection.storageType === StorageType.LOCAL) {
      try {
        return new LocalStorageProvider(
          connection.localPaths ?? [],
          `LocalStorageProvider:${connection.slug}`,
          (key, expiresInSeconds) => localDownloadPath(connection.id, key, expiresInSeconds),
        );
      } catch {
        // Saved paths are validated on write, so this means a row edited by hand.
        throw new StorageResolutionError(
          `La conexión local "${connection.name}" no tiene rutas absolutas válidas.`,
        );
      }
    }
    return new S3StorageProvider(
      {
        endpoint: connection.endpoint ?? '',
        region: connection.region,
        bucket: connection.bucket ?? '',
        accessKey: connection.accessKey ?? '',
        secretKey: connection.secretKey ?? '',
        forcePathStyle: connection.forcePathStyle,
      },
      `S3StorageProvider:${connection.slug}`,
    );
  }

  private resolveLegacy(): StorageProvider {
    const cached = this.cache.get(LEGACY_KEY);
    if (cached) return cached.provider;
    const legacy = readLegacyR2Config(this.config);
    if (!legacy) {
      throw new StorageResolutionError(
        'Este respaldo no tiene conexión de almacenamiento y no hay configuración R2_* para leerlo.',
      );
    }
    const provider = new S3StorageProvider(legacy, 'S3StorageProvider:r2-env');
    this.cache.set(LEGACY_KEY, { version: 0, provider });
    return provider;
  }
}
