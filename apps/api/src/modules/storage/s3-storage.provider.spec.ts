/// <reference types="jest" />
import { Logger } from '@nestjs/common';
import { createServer as createHttpServer } from 'http';
import type { AddressInfo } from 'net';
import { Readable } from 'stream';
import { S3StorageProvider, type S3StorageConfig } from './s3-storage.provider';
import { Upload } from '@aws-sdk/lib-storage';

jest.mock('@aws-sdk/lib-storage');

function createService(overrides: Partial<S3StorageConfig> = {}): S3StorageProvider {
  return new S3StorageProvider({
    endpoint: 'https://account.r2.cloudflarestorage.com',
    region: null,
    bucket: 'test-bucket',
    accessKey: 'test-access-key',
    secretKey: 'test-secret-key',
    forcePathStyle: false,
    ...overrides,
  });
}

describe('S3StorageProvider', () => {
  let service: S3StorageProvider;

  beforeEach(() => {
    service = createService();
  });

  it('is available with a bucket, and unavailable without one', () => {
    expect(service.isAvailable()).toBe(true);
    expect(createService({ bucket: '' }).isAvailable()).toBe(false);
  });

  it('checkHealth reports down instead of waiting for a store that never answers', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(50));
    const server = createHttpServer(() => undefined);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const { port } = server.address() as AddressInfo;
      service = createService({ endpoint: `http://127.0.0.1:${port}` });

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
        endpoint: `http://127.0.0.1:${port}`,
        forcePathStyle: true,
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
    it('uses virtual-hosted addressing against a Cloudflare R2 endpoint', async () => {
      const url = new URL(await service.getSignedUrl('dumps/a.dump', 900));

      expect(url.protocol).toBe('https:');
      expect(url.host).toBe('test-bucket.account.r2.cloudflarestorage.com');
      expect(url.pathname).toBe('/dumps/a.dump');
    });

    it('uses path-style addressing against a self-hosted endpoint when forcePathStyle is set', async () => {
      const selfHosted = createService({
        endpoint: 'http://garage:3900',
        forcePathStyle: true,
      });

      const url = new URL(await selfHosted.getSignedUrl('dumps/a.dump', 900));

      expect(url.origin).toBe('http://garage:3900');
      expect(url.pathname).toBe('/test-bucket/dumps/a.dump');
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
