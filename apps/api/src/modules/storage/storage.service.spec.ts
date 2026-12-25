import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { StorageService } from './storage.service';
import { StorageRepository } from './storage.repository';
import { StorageProbe } from './storage-probe.service';
import { StorageType } from '../../database/enums/storage-type.enum';
import { CreateStorageConnectionDto } from './dto/create-storage-connection.dto';

describe('StorageService', () => {
  let service: StorageService;
  let probe: { probe: jest.Mock };
  let repository: {
    findAll: jest.Mock;
    findById: jest.Mock;
    findByIdSafe: jest.Mock;
    findAllSlugs: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };

  const s3Dto: CreateStorageConnectionDto = {
    name: 'Prod S3',
    storageType: StorageType.S3,
    color: '#AABBCC',
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
    bucket: 'dumps',
    accessKey: 'AKIA',
    secretKey: 'shhh',
  };
  const localDto: CreateStorageConnectionDto = {
    name: 'NAS',
    storageType: StorageType.LOCAL,
    color: '#123456',
    localPaths: ['/mnt/a', '/mnt/b'],
  };

  beforeEach(() => {
    repository = {
      findAll: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
      findByIdSafe: jest.fn(),
      findAllSlugs: jest.fn().mockResolvedValue([]),
      create: jest.fn(async (data) => ({ id: 'new', ...data })),
      update: jest.fn(async (id, changes) => ({ id, ...changes })),
      softDelete: jest.fn(async () => ({ isActive: false })),
    };
    probe = { probe: jest.fn().mockResolvedValue({ success: true }) };
    service = new StorageService(
      repository as unknown as StorageRepository,
      probe as unknown as StorageProbe,
    );
  });

  it('stores object fields, lowercases colour, nulls local fields, slugifies and auto-regions R2', async () => {
    await service.create(s3Dto);
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ color: '#aabbcc', bucket: 'dumps', localPaths: null, slug: 'prod-s3' }),
    );
    await service.create({ ...s3Dto, storageType: StorageType.R2, region: undefined });
    expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ region: 'auto' }));
  });

  it.each(['endpoint', 'bucket', 'accessKey', 'secretKey'] as const)(
    'rejects object storage missing %s',
    async (field) => {
      await expect(service.create({ ...s3Dto, [field]: undefined })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it('maps a concurrent single-default violation to 409, but not other db errors', async () => {
    repository.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));
    await expect(service.create({ ...s3Dto, isDefault: true })).rejects.toBeInstanceOf(
      ConflictException,
    );
    const boom = new Error('connection reset');
    repository.create.mockRejectedValueOnce(boom);
    await expect(service.create(s3Dto)).rejects.toBe(boom);
  });

  it('stores trimmed local paths (POSIX, Windows, UNC) and nulls object fields', async () => {
    await service.create({ ...localDto, localPaths: [' /mnt/a ', 'C:\\dumps', '\\\\nas\\share'] });
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        localPaths: ['/mnt/a', 'C:\\dumps', '\\\\nas\\share'],
        endpoint: null,
        secretKey: null,
      }),
    );
  });

  it.each([
    ['a relative path', ['data/dumps']],
    ['a traversal segment', ['/mnt/../etc']],
    ['a null byte', ['/mnt/a\0b']],
    ['duplicate paths', ['/mnt/a', '/mnt/a']],
    ['a /proc path', ['/proc/restobase']],
    ['a /sys path reached through dot segments', ['/./sys/dumps']],
    ['an empty list', []],
  ])('rejects local paths with %s', async (_case, localPaths) => {
    await expect(service.create({ ...localDto, localPaths })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('suffixes the slug to avoid a retired connection, soft-deleted included', async () => {
    repository.findAllSlugs.mockResolvedValue(['prod-s3']);
    await service.create(s3Dto);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ slug: 'prod-s3-2' }));
  });

  it('reads one connection through the safe (non-decrypting) load, or 404s', async () => {
    repository.findByIdSafe.mockResolvedValueOnce({ id: 'abc' });
    await expect(service.findById('abc')).resolves.toEqual({ id: 'abc' });
    expect(repository.findById).not.toHaveBeenCalled();
    repository.findByIdSafe.mockResolvedValueOnce(null);
    await expect(service.findById('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('testConfig probes the normalized config without persisting it', async () => {
    await service.testConfig(s3Dto);
    expect(repository.create).not.toHaveBeenCalled();
    expect(probe.probe).toHaveBeenCalledWith(
      expect.objectContaining({ storageType: StorageType.S3, bucket: 'dumps', localPaths: null }),
    );
  });

  it('testConfig rejects an invalid config before probing', async () => {
    await expect(service.testConfig({ ...s3Dto, bucket: undefined })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(probe.probe).not.toHaveBeenCalled();
  });

  it('testById probes the full (decrypted) row, or 404s', async () => {
    repository.findById.mockResolvedValueOnce({ id: 'abc', storageType: StorageType.S3 });
    await service.testById('abc');
    expect(probe.probe).toHaveBeenCalledWith(expect.objectContaining({ id: 'abc' }));
    repository.findById.mockResolvedValueOnce(null);
    await expect(service.testById('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('update', () => {
    it('writes only object-type fields for an object connection, lowercasing the colour', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c1', storageType: StorageType.S3 });
      await service.update('c1', { color: '#FFEE00', bucket: 'new', localPaths: ['/ignored'] });
      expect(repository.update).toHaveBeenCalledWith('c1', { color: '#ffee00', bucket: 'new' });
    });

    it('normalizes and writes localPaths for a local connection', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c2', storageType: StorageType.LOCAL });
      await service.update('c2', { localPaths: [' /mnt/x ', '/mnt/y'], secretKey: 'ignored' });
      expect(repository.update).toHaveBeenCalledWith('c2', { localPaths: ['/mnt/x', '/mnt/y'] });
    });

    it('rejects an invalid local path and 404s a missing connection', async () => {
      repository.findByIdSafe.mockResolvedValueOnce({ id: 'c2', storageType: StorageType.LOCAL });
      await expect(service.update('c2', { localPaths: ['../x'] })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      repository.findByIdSafe.mockResolvedValueOnce(null);
      await expect(service.update('gone', { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a concurrent single-default violation to 409', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c1', storageType: StorageType.S3 });
      repository.update.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505' }));
      await expect(service.update('c1', { isDefault: true })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('a local connection as the default', () => {
    it('is allowed on create and on update', async () => {
      await service.create({ ...localDto, isDefault: true });
      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ isDefault: true }));

      repository.findByIdSafe.mockResolvedValue({ id: 'c2', storageType: StorageType.LOCAL });
      await service.update('c2', { isDefault: true });
      expect(repository.update).toHaveBeenCalledWith('c2', { isDefault: true });
    });
  });

  describe('delete', () => {
    it('soft-deletes a non-default connection without confirmation', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c1', name: 'S3', isDefault: false });
      await service.delete('c1', {});
      expect(repository.softDelete).toHaveBeenCalledWith('c1');
    });

    it('requires the exact name to delete the default, and proceeds once it matches', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c1', name: 'Primary', isDefault: true });
      await expect(service.delete('c1', {})).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.delete('c1', { confirmName: 'Wrong' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repository.softDelete).not.toHaveBeenCalled();
      await service.delete('c1', { confirmName: 'Primary' });
      expect(repository.softDelete).toHaveBeenCalledWith('c1');
    });

    it('refuses to delete a storage in use, naming the connections that use it', async () => {
      repository.findByIdSafe.mockResolvedValue({ id: 'c1', name: 'NAS', isDefault: false });
      repository.softDelete.mockResolvedValue({ usedBy: ['Billing', 'Orders'] });

      const refusal = service.delete('c1', {});

      await expect(refusal).rejects.toBeInstanceOf(ConflictException);
      await expect(refusal).rejects.toThrow('Billing, Orders');
    });

    it('404s a missing connection', async () => {
      repository.findByIdSafe.mockResolvedValue(null);
      await expect(service.delete('gone', {})).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
