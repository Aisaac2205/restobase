import { ConfigService } from '@nestjs/config';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import { S3StorageProvider } from '../backup/r2.service';
import { StorageRepository } from './storage.repository';
import { StorageResolutionError, StorageResolver } from './storage-resolver.service';

function connection(overrides: Partial<StorageConnectionEntity> = {}): StorageConnectionEntity {
  return {
    id: 'st-1',
    name: 'Prod S3',
    slug: 'prod-s3',
    storageType: StorageType.S3,
    color: '#8b5cf6',
    isDefault: true,
    isActive: true,
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
    bucket: 'dumps',
    forcePathStyle: false,
    accessKey: 'AKIA',
    secretKey: 'shhh',
    localPaths: null,
    createdAt: new Date('2026-08-01T10:00:00Z'),
    updatedAt: new Date('2026-08-01T10:00:00Z'),
    ...overrides,
  } as StorageConnectionEntity;
}

const R2_ENV: Record<string, unknown> = {
  'r2.endpoint': 'https://acct.r2.cloudflarestorage.com',
  'r2.bucket': 'legacy',
  'r2.accessKey': 'AKIA',
  'r2.secretKey': 'shhh',
};

describe('StorageResolver', () => {
  let repository: {
    findForResolution: jest.Mock;
    findDefaultForResolution: jest.Mock;
    findActiveForResolution: jest.Mock;
  };

  function build(env: Record<string, unknown> = {}) {
    const config = {
      get: jest.fn((key: string, fallback?: unknown) => env[key] ?? fallback),
    } as unknown as ConfigService;
    return new StorageResolver(repository as unknown as StorageRepository, config);
  }

  beforeEach(() => {
    repository = {
      findForResolution: jest.fn(),
      findDefaultForResolution: jest.fn(),
      findActiveForResolution: jest.fn(),
    };
  });

  it('lists every readable active connection with its name and colour, local ones left out', async () => {
    repository.findActiveForResolution.mockResolvedValue([
      connection({ id: 'st-1', name: 'Prod S3', color: '#8b5cf6' }),
      connection({ id: 'st-2', storageType: StorageType.LOCAL, localPaths: ['/mnt/a'] }),
    ]);

    const listed = await build().resolveActive();

    expect(listed).toEqual([
      expect.objectContaining({ storageConnectionId: 'st-1', name: 'Prod S3', color: '#8b5cf6' }),
    ]);
    expect(listed[0].provider).toBeInstanceOf(S3StorageProvider);
  });

  it('builds an S3-compatible provider for a pinned connection, soft-deleted included', async () => {
    repository.findForResolution.mockResolvedValue(connection({ isActive: false }));

    const provider = await build().resolve('st-1');

    expect(repository.findForResolution).toHaveBeenCalledWith('st-1');
    expect(provider).toBeInstanceOf(S3StorageProvider);
    expect(provider.isAvailable()).toBe(true);
  });

  it('reuses the cached provider until the row is edited', async () => {
    const resolver = build();
    repository.findForResolution.mockResolvedValue(connection());
    const first = await resolver.resolve('st-1');
    expect(await resolver.resolve('st-1')).toBe(first);

    repository.findForResolution.mockResolvedValue(
      connection({ updatedAt: new Date('2026-09-01T10:00:00Z') }),
    );
    expect(await resolver.resolve('st-1')).not.toBe(first);
  });

  it('fails clearly for a connection that does not exist', async () => {
    repository.findForResolution.mockResolvedValue(null);
    await expect(build().resolve('missing')).rejects.toBeInstanceOf(StorageResolutionError);
  });

  it('refuses a local connection until the filesystem driver exists', async () => {
    repository.findForResolution.mockResolvedValue(
      connection({ storageType: StorageType.LOCAL, localPaths: ['/mnt/a'] }),
    );
    await expect(build().resolve('st-1')).rejects.toThrow('almacenamiento local');
  });

  it('resolves the default together with its id', async () => {
    repository.findDefaultForResolution.mockResolvedValue(connection({ id: 'st-default' }));

    const resolved = await build().resolveDefault();

    expect(resolved.storageConnectionId).toBe('st-default');
    expect(resolved.provider).toBeInstanceOf(S3StorageProvider);
  });

  it('fails loudly instead of picking a target when there is no default', async () => {
    repository.findDefaultForResolution.mockResolvedValue(null);
    await expect(build().resolveDefault()).rejects.toThrow(
      'No hay almacenamiento predeterminado configurado.',
    );
  });

  it('reads a job without a connection through the R2_* configuration', async () => {
    const provider = await build(R2_ENV).resolve(null);
    expect(provider.isAvailable()).toBe(true);
    expect(repository.findForResolution).not.toHaveBeenCalled();
  });

  it('fails clearly for a job without a connection when R2_* is not configured', async () => {
    await expect(build().resolve(null)).rejects.toBeInstanceOf(StorageResolutionError);
  });
});
