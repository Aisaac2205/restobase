import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { constants } from 'fs';
import { FileHandle, access, mkdir, open, readdir, rename, stat, unlink } from 'fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';
import { Readable, addAbortSignal } from 'stream';
import type { StorageObject } from '../backup/interfaces/storage-object.interface';
import type {
  StorageDeleteManyResult,
  StorageHealth,
  StorageProvider,
  StorageReplicaResult,
  StorageRequestOptions,
  StorageUploadOptions,
} from '../backup/storage-provider.interface';
import { StorageResolutionError } from './storage-resolution.error';
import { isKernelFsPath } from './local-path';

const TMP_SUFFIX = '.tmp';
const PROBE_PREFIX = '.restobase-probe-';
const HEALTH_TTL_MS = 30_000;

/** One path's share of an upload: written to `tmpPath`, renamed to `finalPath` when complete. */
interface UploadTarget extends Omit<StorageReplicaResult, 'success'> {
  finalPath: string;
  tmpPath: string;
  handle?: FileHandle;
}

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code;
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * A storage on the host's filesystem: 1 to 3 absolute paths, each holding a
 * full copy of every dump. A write is best effort for availability: it
 * succeeds when at least one path received the whole file, and reads take the
 * first path that has it. Files are written to a temporary name and renamed,
 * so a dump never appears under its final name half written.
 *
 * Object metadata is not kept: nothing reads it back from storage.
 */
export class LocalStorageProvider implements StorageProvider {
  private readonly logger: Logger;
  private readonly roots: string[];
  private healthCache: (StorageHealth & { cachedAt: number }) | null = null;

  /**
   * @param signUrl Builds a short-lived download link for a key (the app's own
   * token endpoint): a filesystem cannot presign a URL the way S3 does.
   */
  constructor(
    paths: string[],
    loggerContext = 'LocalStorageProvider',
    private readonly signUrl?: (key: string, expiresInSeconds: number) => string,
  ) {
    this.logger = new Logger(loggerContext);
    if (paths.length === 0 || paths.some((p) => !isAbsolute(p) || p.includes('\0'))) {
      throw new Error('Local storage needs 1 to 3 absolute paths.');
    }
    this.roots = paths.map((p) => resolve(p));
  }

  isAvailable(): boolean {
    return this.roots.length > 0;
  }

  /** Up while at least one path is writable; the error names the paths that are not. */
  async checkHealth(): Promise<StorageHealth> {
    const now = Date.now();
    if (this.healthCache && now - this.healthCache.cachedAt < HEALTH_TTL_MS) {
      const { status, latencyMs, error } = this.healthCache;
      return { status, latencyMs, error };
    }
    const start = Date.now();
    const failed: string[] = [];
    for (const [index, root] of this.roots.entries()) {
      try {
        this.assertNotKernelFs(root);
        await mkdir(root, { recursive: true });
        await access(root, constants.W_OK);
      } catch (error) {
        failed.push(`path ${index + 1}: ${errorCode(error) ?? errorMessage(error)}`);
      }
    }
    const status = failed.length === this.roots.length ? 'down' : 'up';
    const error = failed.length > 0 ? failed.join('; ') : undefined;
    const health: StorageHealth = { status, latencyMs: Date.now() - start, error };
    this.healthCache = { ...health, cachedAt: now };
    return health;
  }

  /** Resolves with one result per path; rejects only when no path got the whole dump. */
  async upload(key: string, stream: Readable, options?: StorageUploadOptions): Promise<StorageReplicaResult[]> {
    const targets = await Promise.all(this.roots.map((root, i) => this.openTarget(root, i, key)));
    const live = () => targets.filter((t) => !t.error);
    if (options?.abortSignal) addAbortSignal(options.abortSignal, stream);

    try {
      for await (const chunk of stream) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        await Promise.all(live().map((t) => this.writeChunk(t, buffer)));
        if (live().length === 0) break;
      }
      await Promise.all(live().map((t) => this.commit(t)));
    } catch (error) {
      await Promise.all(targets.map((t) => this.discard(t)));
      throw error;
    }

    const results = targets.map(({ index, path, error }) => ({ index, path, success: !error, error }));
    const failures = results.filter((r) => !r.success);
    const reasons = failures.map((f) => `${f.path}: ${f.error}`).join('; ');
    if (failures.length === results.length) throw new Error(`No local path accepted ${key}: ${reasons}`);
    if (failures.length > 0) this.logger.warn(`Some local paths did not receive ${key}: ${reasons}`);
    return results;
  }

  async download(key: string, options?: StorageRequestOptions): Promise<Readable> {
    this.assertSafeKey(key);
    const replica = options?.replica;
    const roots = replica === undefined ? this.roots : this.roots.slice(replica, replica + 1);
    for (const root of roots) {
      let handle: FileHandle;
      try {
        handle = await open(this.pathFor(root, key), 'r');
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') this.logger.warn(`Could not open ${key}: ${errorMessage(error)}`);
        continue;
      }
      const readable = handle.createReadStream();
      if (options?.abortSignal) addAbortSignal(options.abortSignal, readable);
      return readable;
    }
    throw new Error(`Object not found in any local path: ${key}`);
  }

  async downloadJson<T>(key: string, options?: StorageRequestOptions): Promise<T> {
    const chunks: Buffer[] = [];
    for await (const chunk of await this.download(key, options)) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf-8')) as T;
  }

  /** The union of every path's files; a key found in several paths is listed once. */
  async list(prefix = ''): Promise<StorageObject[]> {
    const prefixDir = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/')) : '';
    if (prefixDir) this.assertSafeKey(prefixDir);
    const found = new Map<string, StorageObject>();
    let readable = 0;

    for (const root of this.roots) {
      const start = prefixDir ? this.pathFor(root, prefixDir) : root;
      // A path not created yet is empty, not unreachable.
      const entries = await readdir(start, { recursive: true, withFileTypes: true }).catch((error) => {
        if (errorCode(error) === 'ENOENT') return [];
        this.logger.warn(`Could not list a local path: ${errorMessage(error)}`);
        return undefined;
      });
      if (!entries) continue;
      readable += 1;
      for (const entry of entries) {
        if (!entry.isFile() || entry.name.endsWith(TMP_SUFFIX) || entry.name.startsWith(PROBE_PREFIX)) {
          continue;
        }
        const fullPath = resolve(entry.parentPath, entry.name);
        const key = relative(root, fullPath).split(sep).join('/');
        if (!key.startsWith(prefix) || found.has(key)) continue;
        const info = await stat(fullPath).catch(() => undefined);
        if (!info) continue;
        found.set(key, { key, size: info.size, lastModified: info.mtime, etag: '' });
      }
    }

    if (readable === 0) throw new Error('No local path could be listed.');
    return [...found.values()];
  }

  /** Removes the key from every path; a path that never had it is fine. */
  async delete(key: string): Promise<void> {
    const errors: string[] = [];
    for (const root of this.roots) {
      try {
        await unlink(this.pathFor(root, key));
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') errors.push(errorMessage(error));
      }
    }
    if (errors.length > 0) throw new Error(`Could not delete ${key}: ${errors.join('; ')}`);
  }

  /** Never throws: failures are reported per key, like the S3 provider. */
  async deleteMany(keys: string[]): Promise<StorageDeleteManyResult> {
    const result: StorageDeleteManyResult = { deleted: [], errors: [] };
    for (const key of keys) {
      try {
        await this.delete(key);
        result.deleted.push(key);
      } catch (error) {
        result.errors.push({ key, message: errorMessage(error) });
      }
    }
    return result;
  }

  async getSignedUrl(key: string, expiresIn = 900): Promise<string> {
    this.assertSafeKey(key);
    if (!this.signUrl) {
      throw new StorageResolutionError('Este almacenamiento local no puede generar enlaces de descarga.');
    }
    return this.signUrl(key, expiresIn);
  }

  async getObjectSize(key: string): Promise<number | undefined> {
    for (const root of this.roots) {
      const info = await stat(this.pathFor(root, key)).catch(() => undefined);
      if (info?.isFile()) return info.size;
    }
    return undefined;
  }

  /** Maps a key to its file under one root, refusing anything that would leave it. */
  private pathFor(root: string, key: string): string {
    this.assertSafeKey(key);
    const target = resolve(root, ...key.split('/'));
    if (!target.startsWith(root.endsWith(sep) ? root : root + sep)) {
      throw new Error(`Storage key escapes the local path: ${key}`);
    }
    return target;
  }

  // A connection saved before paths were validated may still hold one; it is
  // refused here, never handed to mkdir (see isKernelFsPath).
  private assertNotKernelFs(root: string): void {
    if (isKernelFsPath(root)) throw new Error('path is on /proc, /sys or /dev');
  }

  private assertSafeKey(key: string): void {
    const badSegment = key.split('/').some((s) => s === '..' || s === '.' || s === '');
    if (badSegment || /[\0\\]/.test(key) || isAbsolute(key)) {
      throw new Error(`Invalid storage key: ${JSON.stringify(key)}`);
    }
  }

  private async openTarget(root: string, index: number, key: string): Promise<UploadTarget> {
    const finalPath = this.pathFor(root, key);
    const tmpPath = `${finalPath}.${randomUUID()}${TMP_SUFFIX}`;
    const target: UploadTarget = { index, path: root, finalPath, tmpPath };
    try {
      this.assertNotKernelFs(root);
      await mkdir(dirname(finalPath), { recursive: true });
      target.handle = await open(target.tmpPath, 'wx');
    } catch (error) {
      target.error = errorCode(error) ?? errorMessage(error);
    }
    return target;
  }

  // A path that fails mid-write is dropped; the others keep receiving the dump.
  private async writeChunk(target: UploadTarget, buffer: Buffer): Promise<void> {
    try {
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesWritten } = await target.handle!.write(buffer, offset, buffer.length - offset);
        offset += bytesWritten;
      }
    } catch (error) {
      await this.discard(target, error);
    }
  }

  private async commit(target: UploadTarget): Promise<void> {
    try {
      await target.handle!.sync();
      await target.handle!.close();
      target.handle = undefined;
      await rename(target.tmpPath, target.finalPath);
    } catch (error) {
      await this.discard(target, error);
    }
  }

  /** Drops the temporary file; with an error, also marks the path as failed. */
  private async discard(target: UploadTarget, error?: unknown): Promise<void> {
    if (error !== undefined) target.error = errorCode(error) ?? errorMessage(error);
    await target.handle?.close().catch(() => undefined);
    target.handle = undefined;
    await unlink(target.tmpPath).catch(() => undefined);
  }
}
