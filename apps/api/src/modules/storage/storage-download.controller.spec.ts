import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { PassThrough, Readable } from 'stream';
import { signDownloadToken } from './download-token';
import { StorageDownloadController } from './storage-download.controller';
import { StorageResolver } from './storage-resolver.service';

describe('StorageDownloadController', () => {
  const originalKey = process.env.ENCRYPTION_KEY;
  let storage: { download: jest.Mock; getObjectSize: jest.Mock };
  let resolver: { resolve: jest.Mock };
  let controller: StorageDownloadController;

  const token = (key = 'shop/backup/x y.dump', expiresAt = Date.now() + 60_000) =>
    signDownloadToken({ storageConnectionId: 'st-1', key, expiresAt });

  const response = () => {
    const res = new PassThrough() as PassThrough & { setHeader: jest.Mock; body: Promise<string> };
    res.setHeader = jest.fn();
    const chunks: Buffer[] = [];
    res.on('data', (chunk: Buffer) => chunks.push(chunk));
    res.body = new Promise((resolve) => res.on('end', () => resolve(Buffer.concat(chunks).toString())));
    return res;
  };

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
    storage = {
      download: jest.fn(async () => Readable.from([Buffer.from('dump-bytes')])),
      getObjectSize: jest.fn().mockResolvedValue(10),
    };
    resolver = { resolve: jest.fn().mockResolvedValue(storage) };
    controller = new StorageDownloadController(resolver as unknown as StorageResolver);
  });
  afterAll(() => {
    process.env.ENCRYPTION_KEY = originalKey;
  });

  it('streams the dump the token names, as an attachment', async () => {
    const res = response();

    await controller.dump(token(), res as unknown as Response);

    expect(resolver.resolve).toHaveBeenCalledWith('st-1');
    expect(storage.download).toHaveBeenCalledWith('shop/backup/x y.dump');
    expect(await res.body).toBe('dump-bytes');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="x_y.dump"');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Length', '10');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it.each([
    ['a missing token', undefined],
    ['a forged token', 'e30.c2ln'],
    ['an expired token', 'expired'],
  ])('answers 403 for %s, without touching storage', async (_label, given) => {
    const value = given === 'expired' ? token('k.dump', Date.now() - 1) : given;
    await expect(controller.dump(value, response() as unknown as Response)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it('answers 404 when the dump is gone', async () => {
    storage.download.mockRejectedValue(new Error('Object not found in any local path'));
    await expect(controller.dump(token(), response() as unknown as Response)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
