import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { isKernelFsPath } from './local-path';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import {
  StoragePathTestResult,
  StorageTestResult,
} from './interfaces/storage-test-result.interface';

const TEST_TIMEOUT_MS = 5_000;

/** The fields a probe needs; satisfied by both a saved entity and a normalized DTO. */
export type StorageProbeTarget = Pick<
  StorageConnectionEntity,
  | 'storageType'
  | 'endpoint'
  | 'region'
  | 'bucket'
  | 'forcePathStyle'
  | 'accessKey'
  | 'secretKey'
  | 'localPaths'
>;

@Injectable()
export class StorageProbe {
  private readonly logger = new Logger(StorageProbe.name);

  probe(target: StorageProbeTarget): Promise<StorageTestResult> {
    return target.storageType === StorageType.LOCAL
      ? this.probeLocal(target.localPaths ?? [])
      : this.probeObjectStorage(target);
  }

  // One HeadBucket round-trip: it proves the endpoint, credentials and bucket
  // without reading or writing an object.
  private async probeObjectStorage(target: StorageProbeTarget): Promise<StorageTestResult> {
    this.assertSafeEndpoint(target.endpoint);
    const client = new S3Client({
      region: target.region ?? 'auto',
      endpoint: target.endpoint ?? undefined,
      forcePathStyle: target.forcePathStyle,
      credentials: {
        accessKeyId: target.accessKey ?? '',
        secretAccessKey: target.secretKey ?? '',
      },
    });
    const start = Date.now();
    try {
      await client.send(new HeadBucketCommand({ Bucket: target.bucket ?? undefined }), {
        abortSignal: AbortSignal.timeout(TEST_TIMEOUT_MS),
      });
      return { success: true, latencyMs: Date.now() - start };
    } catch (error) {
      return { success: false, latencyMs: Date.now() - start, error: this.describe(error) };
    } finally {
      client.destroy();
    }
  }

  // Each destination is proven by writing, reading back and deleting a unique
  // marker file (never an existing file). `success` holds only if every path passed.
  private async probeLocal(paths: string[]): Promise<StorageTestResult> {
    const results: StoragePathTestResult[] = [];
    for (let index = 0; index < paths.length; index += 1) {
      results.push(await this.probePath(index, paths[index]));
    }
    return {
      success: results.length > 0 && results.every((r) => r.success),
      paths: results,
    };
  }

  private async probePath(index: number, dir: string): Promise<StoragePathTestResult> {
    const start = Date.now();
    const marker = join(dir, `.restobase-probe-${randomUUID()}`);
    // Checked before touching the disk: mkdir under /proc would never return.
    if (isKernelFsPath(dir)) {
      return { index, success: false, latencyMs: 0, error: 'La ruta no puede estar en /proc, /sys ni /dev.' };
    }
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(marker, 'ok', { flag: 'wx' });
      const read = await readFile(marker, 'utf8');
      await unlink(marker);
      return { index, success: read === 'ok', latencyMs: Date.now() - start };
    } catch (error) {
      await unlink(marker).catch(() => undefined);
      return { index, success: false, latencyMs: Date.now() - start, error: this.describe(error) };
    }
  }

  // The "test connection" button must not become an SSRF probe of the internal
  // network: refuse an endpoint pointed at the cloud metadata address or any
  // link-local host. http is allowed (self-hosted S3 is often plain), hence this
  // check rather than a scheme block.
  private assertSafeEndpoint(endpoint: string | null): void {
    if (!endpoint) return;
    let host: string;
    try {
      host = new URL(endpoint).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    } catch {
      throw new BadRequestException('El endpoint no es una URL válida.');
    }
    const blocked =
      host === 'metadata.google.internal' ||
      host.startsWith('169.254.') ||
      host.startsWith('fd00:ec2:') ||
      host.endsWith('::ffff:169.254.169.254');
    if (blocked) {
      throw new BadRequestException('El endpoint apunta a una dirección no permitida.');
    }
  }

  // Maps an SDK or filesystem failure to a short, safe message. Never returns the
  // raw error: it can echo the endpoint, a signed URL or an access key.
  private describe(error: unknown): string {
    const name = (error as { name?: string }).name;
    const code = (error as { Code?: string }).Code ?? (error as { code?: string }).code;
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    const tag = name ?? code ?? '';

    if (name === 'TimeoutError' || name === 'AbortError')
      return 'La prueba de conexión agotó el tiempo de espera.';
    if (status === 404 || tag === 'NotFound' || tag === 'NoSuchBucket')
      return 'El bucket no existe o no es accesible.';
    if (status === 403 || tag === 'Forbidden' || tag === 'AccessDenied')
      return 'Acceso denegado: las credenciales no tienen permiso sobre el bucket.';
    if (tag === 'InvalidAccessKeyId' || tag === 'SignatureDoesNotMatch')
      return 'Credenciales inválidas.';
    if (['ENOTFOUND', 'ECONNREFUSED', 'EHOSTUNREACH', 'ETIMEDOUT'].includes(code ?? ''))
      return 'No se pudo alcanzar el endpoint de almacenamiento.';
    if (code === 'EACCES' || code === 'EPERM') return 'Permiso denegado en la ruta.';
    if (code === 'ENOENT') return 'La ruta no existe y no se pudo crear.';
    this.logger.warn(`Storage probe failed: ${tag || 'unknown error'}`);
    return 'No se pudo completar la prueba de conexión.';
  }
}
