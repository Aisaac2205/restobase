import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { BackupJobEntity } from '../../database/entities/backup-job.entity';
import { StorageConnectionEntity } from '../../database/entities/storage-connection.entity';
import { StorageType } from '../../database/enums/storage-type.enum';
import {
  LEGACY_STORAGE_COLOR,
  LEGACY_STORAGE_NAME,
  LegacyStorageSeedService,
  R2_ENV_DEPRECATION_WARNING,
} from './legacy-storage-seed.service';

const R2_CONFIG: Record<string, unknown> = {
  'r2.endpoint': 'https://acct.r2.cloudflarestorage.com',
  'r2.bucket': 'dumps',
  'r2.accessKey': 'AKIA',
  'r2.secretKey': 'shhh',
  'r2.forcePathStyle': false,
};

describe('LegacyStorageSeedService', () => {
  let manager: {
    query: jest.Mock;
    count: jest.Mock;
    exists: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };

  function build(config: Record<string, unknown> = R2_CONFIG) {
    const configService = {
      get: jest.fn((key: string, fallback?: unknown) => config[key] ?? fallback),
    } as unknown as ConfigService;
    return new LegacyStorageSeedService(dataSource as unknown as DataSource, configService);
  }

  /** `exists` answers in call order: unpinned jobs, then (when creating) a default. */
  function arrange({ connections = 0, unpinnedJobs = true, hasDefault = false, reusable = null as { id: string } | null }) {
    manager.count.mockResolvedValue(connections);
    manager.exists.mockResolvedValueOnce(unpinnedJobs).mockResolvedValueOnce(hasDefault);
    manager.findOne.mockResolvedValue(reusable);
  }

  beforeEach(() => {
    manager = {
      query: jest.fn().mockResolvedValue(undefined),
      count: jest.fn(),
      exists: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([{ slug: 'r2-legacy' }]),
      create: jest.fn((_entity: unknown, data: object) => data),
      save: jest.fn(async (data: object) => ({ id: 'legacy-id', ...data })),
      update: jest.fn().mockResolvedValue({ affected: 3 }),
    };
    dataSource = {
      transaction: jest.fn((work: (m: EntityManager) => Promise<void>) =>
        work(manager as unknown as EntityManager),
      ),
    };
  });

  it('creates R2 (legacy) as the default and pins every unpinned job to its id', async () => {
    arrange({});
    await build().onApplicationBootstrap();

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      ['storage:legacy-seed'],
    );
    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: LEGACY_STORAGE_NAME,
        slug: 'r2-legacy-2', // a retired connection still holds the plain slug
        storageType: StorageType.R2,
        color: LEGACY_STORAGE_COLOR,
        isDefault: true,
        endpoint: 'https://acct.r2.cloudflarestorage.com',
        bucket: 'dumps',
        accessKey: 'AKIA',
        secretKey: 'shhh',
      }),
    );
    expect(manager.update).toHaveBeenCalledWith(
      BackupJobEntity,
      { storageConnectionId: IsNull() },
      { storageConnectionId: 'legacy-id' },
    );
  });

  it('does not take the default from a connection the admin already chose', async () => {
    arrange({ connections: 1, hasDefault: true });
    await build().onApplicationBootstrap();

    expect(manager.save).toHaveBeenCalledWith(expect.objectContaining({ isDefault: false }));
  });

  it('reuses an active R2 connection on the same endpoint and bucket', async () => {
    arrange({ connections: 1, reusable: { id: 'existing-id' } });
    await build().onApplicationBootstrap();

    expect(manager.findOne).toHaveBeenCalledWith(
      StorageConnectionEntity,
      expect.objectContaining({
        where: expect.objectContaining({ storageType: StorageType.R2, bucket: 'dumps', isActive: true }),
      }),
    );
    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).toHaveBeenCalledWith(
      BackupJobEntity,
      { storageConnectionId: IsNull() },
      { storageConnectionId: 'existing-id' },
    );
  });

  it('does nothing once connections exist and every job is pinned', async () => {
    arrange({ connections: 2, unpinnedJobs: false });
    await build().onApplicationBootstrap();

    expect(manager.save).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('skips entirely without a complete R2 configuration', async () => {
    await build({ ...R2_CONFIG, 'r2.secretKey': '' }).onApplicationBootstrap();
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  describe('R2_* deprecation warning', () => {
    let warn: jest.SpyInstance;

    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => warn.mockRestore());

    it('warns on every boot while R2_* is configured, even with nothing left to seed', async () => {
      arrange({ connections: 1, unpinnedJobs: false });
      await build().onApplicationBootstrap();

      expect(warn).toHaveBeenCalledWith(R2_ENV_DEPRECATION_WARNING);
      expect(R2_ENV_DEPRECATION_WARNING).toContain(LEGACY_STORAGE_NAME);
    });

    it('stays quiet without R2_*', async () => {
      await build({}).onApplicationBootstrap();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('never stops the boot when the seed fails', async () => {
    dataSource.transaction.mockRejectedValue(new Error('db down'));
    await expect(build().onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
