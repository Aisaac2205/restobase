import type { Readable } from 'stream';
import type { R2Object } from './interfaces/r2-object.interface';

/** DI token for the active storage backend, resolved behind the StorageProvider interface. */
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface StorageRequestOptions {
  /** Ends the request when it fires. */
  abortSignal?: AbortSignal;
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

export interface StorageDeleteManyResult {
  deleted: string[];
  errors: { key: string; message: string }[];
}

/**
 * Object-storage backend used for dumps and manifests. Abstracts the concrete
 * implementation (today an S3-compatible client for Cloudflare R2) so callers
 * depend on this contract, not on a specific provider.
 */
export interface StorageProvider {
  isAvailable(): boolean;
  checkHealth(): Promise<StorageHealth>;
  upload(key: string, stream: Readable, options?: StorageUploadOptions): Promise<void>;
  download(key: string, options?: StorageRequestOptions): Promise<Readable>;
  downloadJson<T>(key: string, options?: StorageRequestOptions): Promise<T>;
  list(prefix?: string): Promise<R2Object[]>;
  delete(key: string): Promise<void>;
  deleteMany(keys: string[]): Promise<StorageDeleteManyResult>;
  getSignedUrl(key: string, expiresIn?: number): Promise<string>;
  getObjectSize(key: string, options?: StorageRequestOptions): Promise<number | undefined>;
}
