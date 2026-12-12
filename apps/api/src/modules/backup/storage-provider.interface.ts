import type { Readable } from 'stream';
import type { StorageObject } from './interfaces/storage-object.interface';
import type { StorageReplica } from '../../database/entities/backup-job.entity';

export interface StorageRequestOptions {
  /** Ends the request when it fires. */
  abortSignal?: AbortSignal;
  /**
   * Read only this copy (its index in the storage's paths), on a storage that
   * keeps several. Single-copy storages ignore it.
   */
  replica?: number;
}

export interface StorageUploadOptions {
  metadata?: Record<string, string>;
  /** Multipart part size and queue depth stay tunable per upload (large dumps need bigger parts). */
  partSize?: number;
  queueSize?: number;
  abortSignal?: AbortSignal;
}

export interface StorageHealth {
  status: 'up' | 'down' | 'unconfigured';
  latencyMs?: number;
  error?: string;
}

/** Where one upload landed, for a storage that keeps several copies: one entry per copy. */
export type StorageReplicaResult = StorageReplica;

export interface StorageDeleteManyResult {
  deleted: string[];
  errors: { key: string; message: string }[];
}

/**
 * Storage backend used for dumps and manifests. Abstracts the concrete
 * implementation (an S3-compatible bucket, or the host's filesystem) so callers
 * depend on this contract, not on a specific provider.
 */
export interface StorageProvider {
  isAvailable(): boolean;
  checkHealth(): Promise<StorageHealth>;
  /** A storage with several copies resolves with where the upload landed; a single-copy one with nothing. */
  upload(
    key: string,
    stream: Readable,
    options?: StorageUploadOptions,
  ): Promise<StorageReplicaResult[] | void>;
  download(key: string, options?: StorageRequestOptions): Promise<Readable>;
  downloadJson<T>(key: string, options?: StorageRequestOptions): Promise<T>;
  list(prefix?: string): Promise<StorageObject[]>;
  delete(key: string): Promise<void>;
  deleteMany(keys: string[]): Promise<StorageDeleteManyResult>;
  getSignedUrl(key: string, expiresIn?: number): Promise<string>;
  getObjectSize(key: string, options?: StorageRequestOptions): Promise<number | undefined>;
}
