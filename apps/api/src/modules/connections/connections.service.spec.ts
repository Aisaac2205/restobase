import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { ConnectionsService } from './connections.service';
import { ConnectionsRepository } from './connections.repository';
import { DbTypeEnum } from '../../database/enums/db-type.enum';
import { Environment } from '../../database/enums/environment.enum';
import { ServerFingerprintService } from './server-fingerprint.service';

describe('ConnectionsService physical target uniqueness', () => {
  let service: ConnectionsService;
  let fingerprints: { read: jest.Mock; assertNotControlDatabase: jest.Mock };
  let repository: {
    findAllSlugs: jest.Mock;
    findActiveByTarget: jest.Mock;
    findByIdSafe: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };

  const createDto = {
    name: 'Orders QA',
    environment: Environment.QA,
    dbType: DbTypeEnum.POSTGRES,
    host: ' DB.Internal ',
    port: 5432,
    database: 'orders',
    username: 'user',
    password: 'secret',
  };

  const existing = {
    id: 'conn-1',
    name: 'Orders QA',
    environment: Environment.QA,
    dbType: DbTypeEnum.POSTGRES,
    host: 'db.internal',
    port: 5432,
    database: 'orders',
  };

  const uniqueViolation = () =>
    Object.assign(new QueryFailedError('INSERT', [], new Error('duplicate key')), {
      code: '23505',
    });

  beforeEach(() => {
    repository = {
      findAllSlugs: jest.fn().mockResolvedValue([]),
      findActiveByTarget: jest.fn().mockResolvedValue(null),
      findByIdSafe: jest.fn().mockResolvedValue(existing),
      create: jest.fn(async (data) => ({ id: 'new', ...data })),
      update: jest.fn(async (id, data) => ({ ...existing, ...data, id })),
    };
    fingerprints = {
      read: jest.fn().mockResolvedValue('postgres:111/orders'),
      assertNotControlDatabase: jest.fn().mockResolvedValue(undefined),
    };
    service = new ConnectionsService(
      repository as unknown as ConnectionsRepository,
      fingerprints as unknown as ServerFingerprintService,
    );
  });

  describe('server fingerprint', () => {
    it('is read and stored when a PROD connection is created', async () => {
      await service.create({ ...createDto, environment: Environment.PROD });

      expect(fingerprints.read).toHaveBeenCalledWith(
        expect.objectContaining({ host: 'DB.Internal', database: 'orders', dbType: DbTypeEnum.POSTGRES }),
      );
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ serverFingerprint: 'postgres:111/orders' }),
      );
    });

    it('does not make the PROD connection fail when the server cannot be asked', async () => {
      fingerprints.read.mockResolvedValue(null);

      await service.create({ ...createDto, environment: Environment.PROD });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ serverFingerprint: null }),
      );
    });

    it('is left alone for connections that are not PROD', async () => {
      await service.create(createDto);

      expect(fingerprints.read).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('looks the target up with the host trimmed', async () => {
      await service.create(createDto);
      expect(repository.findActiveByTarget).toHaveBeenCalledWith({
        dbType: DbTypeEnum.POSTGRES,
        host: 'DB.Internal',
        port: 5432,
        database: 'orders',
      });
    });

    it('rejects a target that another active connection already uses', async () => {
      repository.findActiveByTarget.mockResolvedValue({ ...existing, name: 'Orders PROD' });
      await expect(service.create(createDto)).rejects.toBeInstanceOf(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('maps a unique violation raised by a concurrent insert to 409', async () => {
      repository.create.mockRejectedValue(uniqueViolation());
      await expect(service.create(createDto)).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not hide other database errors', async () => {
      const boom = new Error('connection reset');
      repository.create.mockRejectedValue(boom);
      await expect(service.create(createDto)).rejects.toBe(boom);
    });
  });

  describe('update', () => {
    it('checks the merged target and excludes the connection itself', async () => {
      await service.update('conn-1', { port: 5433, password: 'secret' });
      expect(repository.findActiveByTarget).toHaveBeenCalledWith(
        { dbType: DbTypeEnum.POSTGRES, host: 'db.internal', port: 5433, database: 'orders' },
        'conn-1',
      );
    });

    it('rejects moving onto a target that another connection uses', async () => {
      repository.findActiveByTarget.mockResolvedValue({ id: 'conn-2', name: 'Orders PROD' });
      await expect(service.update('conn-1', { database: 'billing' })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('skips the lookup when no target field changes', async () => {
      await service.update('conn-1', { name: 'Renamed' });
      expect(repository.findActiveByTarget).not.toHaveBeenCalled();
    });

    it('maps a unique violation raised by a concurrent update to 409', async () => {
      repository.update.mockRejectedValue(uniqueViolation());
      await expect(
        service.update('conn-1', { port: 5433, password: 'secret' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('requires password when host, port, dbType or username changes (SEC-05)', async () => {
      await expect(service.update('conn-1', { host: 'attacker.internal' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.update('conn-1', { port: 5433 })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.update('conn-1', { dbType: DbTypeEnum.MYSQL })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.update('conn-1', { username: 'other_user' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('strips trailing DNS dot from host on create and update (SEC-08)', async () => {
      await service.create({ ...createDto, host: 'db.internal.' });
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ host: 'db.internal' }),
      );

      await service.update('conn-1', { host: 'qa2.internal.', password: 'secret' });
      expect(repository.update).toHaveBeenCalledWith(
        'conn-1',
        expect.objectContaining({ host: 'qa2.internal' }),
      );
    });

    it('blocks control database self-targeting on create and testConnection (SEC-07)', async () => {
      fingerprints.assertNotControlDatabase.mockRejectedValueOnce(
        new ForbiddenException('control db'),
      );
      await expect(service.create(createDto)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.create).not.toHaveBeenCalled();

      fingerprints.assertNotControlDatabase.mockRejectedValueOnce(
        new ForbiddenException('control db'),
      );
      await expect(service.testConnection(createDto)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects Unix socket path hosts in testConnection (SEC-17)', async () => {
      await expect(
        service.testConnection({ ...createDto, host: '/var/run/postgresql' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
