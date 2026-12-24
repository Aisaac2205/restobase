/// <reference types="jest" />
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createServer as createHttpServer } from 'http';
import type { AddressInfo } from 'net';
import { Readable } from 'stream';
import { S3StorageProvider } from './s3-storage.provider';
import { readLegacyR2Config } from './legacy-r2-config';
import { Upload } from '@aws-sdk/lib-storage';

jest.mock('@aws-sdk/lib-storage');

const baseConfig: Record<string, unknown> = {
  'r2.endpoint': 'https://account.r2.cloudflarestorage.com',
  'r2.accessKey': 'test-access-key',
  'r2.secretKey': 'test-secret-key',
  'r2.bucket': 'test-bucket',
  NODE_ENV: 'test',
};

/** Builds a provider from an `R2_*`-style config map, as the legacy fallback does. */
function createService(overrides: Record<string, unknown> = {}): S3StorageProvider {
  const config = { ...baseConfig, ...overrides };
  const configService = {
    get: jest.fn((key: string, defaultValue?: unknown) => config[key] ?? defaultValue),
  } as unknown as ConfigService;
  return new S3StorageProvider(readLegacyR2Config(configService));
}

describe('S3StorageProvider', () => {
  let service: S3StorageProvider;

  beforeEach(() => {
    service = createService();
  });

  it('isAvailable returns true when R2 credentials and bucket are provided', () => {
    expect(service.isAvailable()).toBe(true);
  });

  it('checkHealth reports down instead of waiting for a store that never answers', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(50));
    const server = createHttpServer(() => undefined);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const { port } = server.address() as AddressInfo;
      service = createService({ 'r2.endpoint': `http://127.0.0.1:${port}` });

      await expect(service.checkHealth()).resolves.toMatchObject({ status: 'down' });
      expect(spy).toHaveBeenCalledWith(3_000);
    } finally {
      spy.mockRestore();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('upload configures multipart upload with 32MB partSize and queueSize 4', async () => {
    const mockDone = jest.fn().mockResolvedValue({});
    const mockAbort = jest.fn().mockResolvedValue({});
    (Upload as unknown as jest.Mock).mockImplementation((opts) => ({
      done: mockDone,
      abort: mockAbort,
      ...opts,
    }));

    const stream = Readable.from(['test content']);
    await service.upload('test.dump', stream, { metadata: { tag: 'unit' } });

    expect(Upload).toHaveBeenCalledWith(
      expect.objectContaining({
        partSize: 32 * 1024 * 1024,
        queueSize: 4,
        leavePartsOnError: false,
      }),
    );
    expect(mockDone).toHaveBeenCalled();
  });

  it('upload calls upload.abort() when upload fails', async () => {
    const mockAbort = jest.fn().mockResolvedValue({});
    const mockDone = jest.fn().mockRejectedValue(new Error('Network error'));
    (Upload as unknown as jest.Mock).mockImplementation((opts) => ({
      done: mockDone,
      abort: mockAbort,
      ...opts,
    }));

    const stream = Readable.from(['test content']);
    await expect(service.upload('failed.dump', stream)).rejects.toThrow('Network error');

    expect(mockAbort).toHaveBeenCalled();
  });

  describe('abort signal', () => {
    const sendOf = (target: S3StorageProvider) =>
      jest.spyOn((target as unknown as { client: { send: jest.Mock } }).client, 'send');

    it('hands the signal of a download to the S3 request', async () => {
      const send = sendOf(service).mockResolvedValue({ Body: Readable.from(['dump']) } as never);
      const controller = new AbortController();

      await service.download('dumps/a.dump', { abortSignal: controller.signal });

      expect(send).toHaveBeenCalledWith(expect.anything(), { abortSignal: controller.signal });
    });

    it('hands the signal of a size lookup to the S3 request', async () => {
      const send = sendOf(service).mockResolvedValue({ ContentLength: 42 } as never);
      const controller = new AbortController();

      await expect(
        service.getObjectSize('dumps/a.dump', { abortSignal: controller.signal }),
      ).resolves.toBe(42);

      expect(send).toHaveBeenCalledWith(expect.anything(), { abortSignal: controller.signal });
    });

    it('hands the signal of a JSON download to the S3 request', async () => {
      const send = sendOf(service).mockResolvedValue({
        Body: Readable.from([Buffer.from('{"a":1}')]),
      } as never);
      const controller = new AbortController();

      await expect(
        service.downloadJson('dumps/a.manifest.json', { abortSignal: controller.signal }),
      ).resolves.toEqual({ a: 1 });

      expect(send).toHaveBeenCalledWith(expect.anything(), { abortSignal: controller.signal });
    });

    it('rejects oversized JSON objects over 5 MiB (SEC-09)', async () => {
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 'a');
      sendOf(service).mockResolvedValue({
        Body: Readable.from([oversized]),
      } as never);

      await expect(service.downloadJson('dumps/huge.manifest.json')).rejects.toThrow(
        'exceeds maximum allowed size',
      );
    });

    it('still serves callers that pass no signal', async () => {
      const send = sendOf(service).mockResolvedValue({ Body: Readable.from(['dump']) } as never);

      await service.download('dumps/a.dump');

      expect(send).toHaveBeenCalledWith(expect.anything(), { abortSignal: undefined });
    });

    it('keeps a size lookup best effort: a failure is a missing size', async () => {
      sendOf(service).mockRejectedValue(new Error('503'));
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(service.getObjectSize('dumps/a.dump')).resolves.toBeUndefined();

      warn.mockRestore();
    });

    it('does not turn an aborted size lookup into a missing size', async () => {
      const controller = new AbortController();
      controller.abort();
      sendOf(service).mockRejectedValue(new Error('Request aborted'));

      await expect(
        service.getObjectSize('dumps/a.dump', { abortSignal: controller.signal }),
      ).rejects.toThrow('Request aborted');
    });

    it('ends a request the storage never answers when the signal fires', async () => {
      // A real socket: this is the case the deadline exists for, a server that
      // accepts the connection and then says nothing.
      const silent = createHttpServer(() => undefined);
      await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
      const { port } = silent.address() as AddressInfo;
      const hung = createService({
        'r2.endpoint': `http://127.0.0.1:${port}`,
        'r2.forcePathStyle': true,
      });
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 100);

      try {
        await expect(
          hung.download('dumps/a.dump', { abortSignal: controller.signal }),
        ).rejects.toMatchObject({ name: 'AbortError' });
      } finally {
        silent.closeAllConnections();
        await new Promise((resolve) => silent.close(resolve));
      }
    });
  });

  describe('addressing style', () => {
    // Presigning is local (no network): the URL shape proves which addressing
    // style and endpoint the underlying S3 client was built with.
    it('uses virtual-hosted addressing against the derived R2 endpoint', async () => {
      const url = new URL(await service.getSignedUrl('dumps/a.dump', 900));

      expect(url.protocol).toBe('https:');
      expect(url.host).toBe('test-bucket.account.r2.cloudflarestorage.com');
      expect(url.pathname).toBe('/dumps/a.dump');
    });

    it('uses path-style addressing against the override endpoint when forcePathStyle is set', async () => {
      const overridden = createService({
        'r2.endpoint': 'http://minio:9000',
        'r2.forcePathStyle': true,
      });

      const url = new URL(await overridden.getSignedUrl('dumps/a.dump', 900));

      expect(url.origin).toBe('http://minio:9000');
      expect(url.pathname).toBe('/test-bucket/dumps/a.dump');
    });

    it('keeps virtual-hosted addressing when forcePathStyle is explicitly off', async () => {
      const derived = createService({ 'r2.forcePathStyle': false });

      const url = new URL(await derived.getSignedUrl('dumps/a.dump', 900));

      expect(url.host).toBe('test-bucket.account.r2.cloudflarestorage.com');
    });
  });

  describe('configuration completeness', () => {
    it.each([
      ['access key', 'r2.accessKey'],
      ['secret key', 'r2.secretKey'],
      ['bucket', 'r2.bucket'],
    ])('is unavailable when the %s is missing', (_label, key) => {
      expect(createService({ [key]: undefined }).isAvailable()).toBe(false);
    });

    it('is available with an endpoint override and S3 credentials', () => {
      const overridden = createService({
        'r2.endpoint': 'http://minio:9000',
        'r2.forcePathStyle': true,
      });

      expect(overridden.isAvailable()).toBe(true);
    });
  });

  describe('deleteMany', () => {
    const sendOf = (target: S3StorageProvider) =>
      jest.spyOn((target as unknown as { client: { send: jest.Mock } }).client, 'send');
    const keys = (n: number) => Array.from({ length: n }, (_, i) => `k/${i}.dump`);

    it('splits more than 1000 keys into batches and reports per-key errors from a partial failure', async () => {
      const all = keys(1500);
      const send = sendOf(service)
        .mockResolvedValueOnce({ Errors: [{ Key: all[3], Message: 'AccessDenied' }] } as never)
        .mockResolvedValueOnce({} as never);

      const result = await service.deleteMany(all);

      expect(send).toHaveBeenCalledTimes(2);
      const first = send.mock.calls[0][0] as unknown as { input: { Delete: { Objects: unknown[] } } };
      const second = send.mock.calls[1][0] as unknown as { input: { Delete: { Objects: unknown[] } } };
      expect(first.input.Delete.Objects).toHaveLength(1000);
      expect(second.input.Delete.Objects).toHaveLength(500);
      expect(result.errors).toEqual([{ key: all[3], message: 'AccessDenied' }]);
      expect(result.deleted).toHaveLength(1499);
      expect(result.deleted).not.toContain(all[3]);
    });

    it('marks every key of a batch as failed when the whole request throws', async () => {
      sendOf(service).mockRejectedValueOnce(new Error('network down'));

      const result = await service.deleteMany(['a.dump', 'b.dump']);

      expect(result.deleted).toEqual([]);
      expect(result.errors).toEqual([
        { key: 'a.dump', message: 'network down' },
        { key: 'b.dump', message: 'network down' },
      ]);
    });
  });
});
