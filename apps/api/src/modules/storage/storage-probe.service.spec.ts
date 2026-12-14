import { BadRequestException } from '@nestjs/common';
import { mkdtemp, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { StorageProbe, StorageProbeTarget } from './storage-probe.service';
import { StorageType } from '../../database/enums/storage-type.enum';

const mockSend = jest.fn();
const mockDestroy = jest.fn();
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: mockSend, destroy: mockDestroy })),
  HeadBucketCommand: jest.fn().mockImplementation((input) => ({ input })),
}));

const objectTarget = (overrides: Partial<StorageProbeTarget> = {}): StorageProbeTarget => ({
  storageType: StorageType.S3,
  endpoint: 'https://s3.amazonaws.com',
  region: 'us-east-1',
  bucket: 'dumps',
  forcePathStyle: false,
  accessKey: 'AKIA',
  secretKey: 'shhh',
  localPaths: null,
  ...overrides,
});

describe('StorageProbe', () => {
  let probe: StorageProbe;

  beforeEach(() => {
    jest.clearAllMocks();
    probe = new StorageProbe();
  });

  describe('object storage', () => {
    it('reports success and destroys the client when HeadBucket resolves', async () => {
      mockSend.mockResolvedValue({});
      const result = await probe.probe(objectTarget());
      expect(result.success).toBe(true);
      expect(mockDestroy).toHaveBeenCalled();
    });

    it.each([
      [{ $metadata: { httpStatusCode: 404 } }, 'no existe'],
      [{ $metadata: { httpStatusCode: 403 } }, 'Acceso denegado'],
      [{ name: 'InvalidAccessKeyId' }, 'Credenciales inválidas'],
      [{ code: 'ENOTFOUND' }, 'No se pudo alcanzar'],
      [{ name: 'TimeoutError' }, 'tiempo de espera'],
    ])('maps %o to a safe message, never the raw error', async (error, fragment) => {
      mockSend.mockRejectedValue(error);
      const result = await probe.probe(objectTarget());
      expect(result.success).toBe(false);
      expect(result.error).toContain(fragment);
    });

    it('never leaks the raw SDK error text or the access key', async () => {
      mockSend.mockRejectedValue(new Error('SignatureDoesNotMatch for key AKIA at https://host'));
      const result = await probe.probe(objectTarget());
      expect(result.error).not.toContain('AKIA');
      expect(result.error).not.toContain('https://host');
    });

    it.each(['http://169.254.169.254', 'http://metadata.google.internal/latest'])(
      'refuses the SSRF-prone endpoint %s',
      async (endpoint) => {
        await expect(probe.probe(objectTarget({ endpoint }))).rejects.toBeInstanceOf(
          BadRequestException,
        );
        expect(mockSend).not.toHaveBeenCalled();
      },
    );

    it('allows a plain-http self-hosted endpoint', async () => {
      mockSend.mockResolvedValue({});
      const result = await probe.probe(objectTarget({ endpoint: 'http://garage.lan:3900' }));
      expect(result.success).toBe(true);
    });
  });

  describe('local', () => {
    it('passes when every path can be written, read back and cleaned up', async () => {
      const a = await mkdtemp(join(tmpdir(), 'probe-a-'));
      const b = await mkdtemp(join(tmpdir(), 'probe-b-'));
      const result = await probe.probe({
        storageType: StorageType.LOCAL,
        endpoint: null, region: null, bucket: null,
        forcePathStyle: false, accessKey: null, secretKey: null,
        localPaths: [a, b],
      });
      expect(result.success).toBe(true);
      expect(result.paths).toEqual([
        expect.objectContaining({ index: 0, success: true }),
        expect.objectContaining({ index: 1, success: true }),
      ]);
    });

    it('fails overall when one path is unusable, and reports which', async () => {
      const good = await mkdtemp(join(tmpdir(), 'probe-ok-'));
      const file = join(good, 'a-file');
      await writeFile(file, 'x');
      const result = await probe.probe({
        storageType: StorageType.LOCAL,
        endpoint: null, region: null, bucket: null,
        forcePathStyle: false, accessKey: null, secretKey: null,
        localPaths: [good, join(file, 'nested')], // second path is under a file
      });
      expect(result.success).toBe(false);
      expect(result.paths?.[0].success).toBe(true);
      expect(result.paths?.[1].success).toBe(false);
    });

    it('refuses a kernel filesystem path without touching the disk', async () => {
      const result = await probe.probe({
        storageType: StorageType.LOCAL,
        endpoint: null, region: null, bucket: null,
        forcePathStyle: false, accessKey: null, secretKey: null,
        localPaths: ['/proc/restobase-probe'],
      });
      expect(result.success).toBe(false);
      expect(result.paths?.[0]).toMatchObject({ success: false, error: expect.stringContaining('/proc') });
    });
  });
});
