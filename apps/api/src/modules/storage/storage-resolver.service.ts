import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { S3StorageProvider } from '../backup/r2.service';
import type { StorageProvider } from '../backup/storage-provider.interface';
import { StorageRepository } from './storage.repository';
import { readLegacyR2Config } from './legacy-r2-config';

/** Why a storage connection could not be turned into a provider; the message is user-facing. */
export class StorageResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageResolutionError';
  }
}

/** A provider together with the connection it was built for. */
export interface ResolvedStorage {
  storageConnectionId: string;
  provider: StorageProvider;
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
 * Turns a storage connection into the provider that reads and writes its dumps.
 *
 * - A job resolves the connection it was pinned to, soft-deleted or not, never
 *   whichever is the default now.
 * - A new backup resolves the default; with none it fails loudly instead of
 *   picking a target on its own.
 * - A job with no connection (it predates them and nothing could be seeded)
 *   falls back to the `R2_*` configuration when it exists.
 *
 * Providers are cached per connection and rebuilt when its row's `updatedAt`
 * moves. The row is read on every resolve, so an edit made through another
 * replica (API or worker) is picked up without any cross-process signal.
 */
@Injectable()
export class StorageResolver {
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

  /**
   * Every active connection that can be read today, for listings that span all
   * of them. Local connections are left out until their driver exists.
   */
  async resolveActive(): Promise<ListedStorage[]> {
    const connections = await this.repository.findActiveForResolution();
    return connections
      .filter((connection) => connection.storageType !== StorageType.LOCAL)
      .map((connection) => ({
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
      // The filesystem driver arrives with phase 5. Until then a backup must
      // fail with a clear reason rather than write nowhere.
      throw new StorageResolutionError(
        `La conexión "${connection.name}" es local y el almacenamiento local aún no está disponible.`,
      );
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
