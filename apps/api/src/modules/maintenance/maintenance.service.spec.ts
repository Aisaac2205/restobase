import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MaintenanceService } from './maintenance.service';
import { BackupService } from '../backup/backup.service';
import { BackupRepository } from '../backup/backup.repository';
import { StorageResolver } from '../storage/storage-resolver.service';
import { RestoreRepository } from '../restore/restore.repository';
import { ConnectionsService } from '../connections/connections.service';
import { ManualRetentionSettingEntity } from '../../database/entities/manual-retention-setting.entity';
import { ConnectionRetentionPolicyEntity } from '../../database/entities/connection-retention-policy.entity';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import { JobStatus } from '../../database/enums/job-status.enum';
import {
  RETENTION_JOB_NAME,
  RETENTION_QUEUE_NAME,
  RETENTION_RUN_JOB_NAME,
  nextRetentionSweepAt,
} from './maintenance.constants';
import { SseService } from '../../shared/sse/sse.service';
import { of } from 'rxjs';
import { EnrichedDump } from '../backup/interfaces/stored-dump.interface';

describe('MaintenanceService', () => {
  let service: MaintenanceService;

  const mockBackupService = {
    listStoredDumps: jest.fn(),
    listConnectionDumps: jest.fn(),
  };

  const mockBackupRepository = {
    findAll: jest.fn(),
    findByFileKeys: jest.fn(),
    deleteByFileKeys: jest.fn(),
    findById: jest.fn(),
    countFailedOlderThan: jest.fn(),
    deleteFailedOlderThan: jest.fn(),
    deleteByIds: jest.fn(),
  };

  const mockR2Service = {
    delete: jest.fn(),
    deleteMany: jest.fn(),
    list: jest.fn(),
  };

  // Every storage resolves to the same mock unless a test says otherwise.
  const mockStorageResolver = {
    resolve: jest.fn(),
    resolveActive: jest.fn(),
  };

  const mockRestoreRepository = {
    findByStatus: jest.fn(),
  };

  const mockConnectionsService = {
    findAll: jest.fn(),
    findBySlug: jest.fn(),
  };

  const mockManualRetentionRepo = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
  };

  const mockRetentionPolicyRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };

  const mockDataSource = {
    createQueryRunner: jest.fn(),
    query: jest.fn(),
  };

  const mockSseService = {
    register: jest.fn(),
    subscribe: jest.fn(),
  };

  const mockRetentionQueue = {
    add: jest.fn(),
    getJob: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    // Default: every requested key is deleted successfully.
    mockR2Service.deleteMany.mockImplementation(async (keys: string[]) => ({
      deleted: keys,
      errors: [],
    }));

    mockStorageResolver.resolve.mockResolvedValue(mockR2Service);
    mockStorageResolver.resolveActive.mockResolvedValue([]);
    // The connection's dumps in one storage ("st-1"), listed through mockR2Service.
    mockBackupService.listConnectionDumps.mockImplementation(
      async (connection: { id: string; slug: string }, prefix: string) => {
        const objects: { key: string; size: number; lastModified: Date; etag: string }[] =
          (await mockR2Service.list(prefix)) ?? [];
        return objects
          .filter((obj) => obj.key.endsWith('.dump'))
          .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime())
          .map((obj) => ({
            ...obj,
            connectionId: connection.id,
            connectionSlug: connection.slug,
            category: obj.key.split('/')[1],
            storageConnectionId: 'st-1',
          }));
      },
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaintenanceService,
        { provide: BackupService, useValue: mockBackupService },
        { provide: BackupRepository, useValue: mockBackupRepository },
        { provide: StorageResolver, useValue: mockStorageResolver },
        { provide: RestoreRepository, useValue: mockRestoreRepository },
        { provide: ConnectionsService, useValue: mockConnectionsService },
        {
          provide: getRepositoryToken(ManualRetentionSettingEntity),
          useValue: mockManualRetentionRepo,
        },
        {
          provide: getRepositoryToken(ConnectionRetentionPolicyEntity),
          useValue: mockRetentionPolicyRepo,
        },
        { provide: DataSource, useValue: mockDataSource },
        { provide: SseService, useValue: mockSseService },
        {
          provide: `BullQueue_${RETENTION_QUEUE_NAME}`,
          useValue: mockRetentionQueue,
        },
      ],
    }).compile();

    service = module.get<MaintenanceService>(MaintenanceService);
  });

  describe('computeDryRun and previewCleanup', () => {
    it('computes enriched dry-run preserving protected floor and active restores', async () => {
      const now = Date.now();
      const mockDumps: EnrichedDump[] = [
        {
          key: 'main-db/manual/dump-1.dump',
          size: 10 * 1024 * 1024,
          lastModified: new Date(now - 1000),
          etag: 'etag-1',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.MANUAL,
          timestamp: '2026-09-25T18:00:00Z',
        },
        {
          key: 'main-db/manual/dump-2.dump',
          size: 20 * 1024 * 1024,
          lastModified: new Date(now - 5 * 24 * 60 * 60 * 1000),
          etag: 'etag-2',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.MANUAL,
          timestamp: '2026-09-20T18:00:00Z',
        },
        {
          key: 'main-db/manual/dump-3.dump',
          size: 30 * 1024 * 1024,
          lastModified: new Date(now - 40 * 24 * 60 * 60 * 1000),
          etag: 'etag-3',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.MANUAL,
          timestamp: '2026-08-15T18:00:00Z',
        },
      ];

      mockBackupService.listStoredDumps.mockResolvedValue(mockDumps);
      mockRestoreRepository.findByStatus.mockResolvedValue([
        { storageKey: 'main-db/manual/dump-2.dump' },
      ]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([
        { fileKey: 'main-db/manual/dump-1.dump', id: 'job-1' },
        { fileKey: 'main-db/manual/dump-2.dump', id: 'job-2' },
        { fileKey: 'main-db/manual/dump-3.dump', id: 'job-3' },
      ]);

      const preview = await service.previewCleanup({
        connectionSlug: 'main-db',
        category: BackupCategory.MANUAL,
        keepLast: 1,
        maxAgeDays: 30,
      });

      expect(preview.count).toBe(1);
      expect(preview.totalBytes).toBe(30 * 1024 * 1024);
      expect(preview.totalSizeMb).toBe(30);
      expect(preview.protectedCount).toBe(2);
      expect(preview.candidates).toHaveLength(3);

      const [c1, c2, c3] = preview.candidates;
      expect(c1.reason).toBe('protected_floor');
      expect(c1.isProtected).toBe(true);
      expect(c1.jobId).toBe('job-1');

      expect(c2.reason).toBe('protected_active_restore');
      expect(c2.isProtected).toBe(true);
      expect(c2.jobId).toBe('job-2');

      expect(c3.reason).toBe('exceeds_max_age');
      expect(c3.isProtected).toBe(false);
      expect(c3.jobId).toBe('job-3');
    });

    it.each([JobStatus.PENDING, JobStatus.RUNNING])(
      'protects the dump a %s restore will read',
      async (status) => {
        mockBackupService.listStoredDumps.mockResolvedValue([
          {
            // The newest dump is kept by the floor, so the queued one is a real candidate.
            key: 'main-db/manual/newest.dump',
            size: 1024 * 1024,
            lastModified: new Date(),
            etag: 'etag-n',
            connectionId: 'conn-1',
            connectionSlug: 'main-db',
            connectionName: 'Main Database',
            dbType: 'postgres',
            category: BackupCategory.MANUAL,
            timestamp: '2026-11-01T18:00:00Z',
          },
          {
            key: 'main-db/manual/queued.dump',
            size: 1024 * 1024,
            lastModified: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
            etag: 'etag-q',
            connectionId: 'conn-1',
            connectionSlug: 'main-db',
            connectionName: 'Main Database',
            dbType: 'postgres',
            category: BackupCategory.MANUAL,
            timestamp: '2026-08-01T18:00:00Z',
          },
        ]);
        mockRestoreRepository.findByStatus.mockImplementation(async (s: JobStatus) =>
          s === status ? [{ storageKey: 'main-db/manual/queued.dump' }] : [],
        );
        mockBackupRepository.findByFileKeys.mockResolvedValue([]);

        const preview = await service.previewCleanup({
          connectionSlug: 'main-db',
          category: BackupCategory.MANUAL,
          maxAgeDays: 30,
        });

        expect(preview.count).toBe(0);
        const queued = preview.candidates.find((c) => c.fileKey === 'main-db/manual/queued.dump');
        expect(queued?.reason).toBe('protected_active_restore');
      },
    );

    it('returns empty preview when no dumps exist', async () => {
      mockBackupService.listStoredDumps.mockResolvedValue([]);

      const preview = await service.previewCleanup({
        connectionSlug: 'empty-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 7,
      });

      expect(preview.count).toBe(0);
      expect(preview.totalBytes).toBe(0);
      expect(preview.totalSizeMb).toBe(0);
      expect(preview.candidates).toEqual([]);
      expect(preview.protectedCount).toBe(0);
    });
  });

  describe('retention across storage connections', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const dump = (storageConnectionId: string, name: string, ageDays: number) => ({
      key: `app-db/daily/${name}.dump`,
      size: 1024 * 1024,
      lastModified: new Date(Date.now() - ageDays * DAY),
      etag: name,
      connectionId: 'conn-1',
      connectionSlug: 'app-db',
      connectionName: 'App DB',
      dbType: 'postgres' as const,
      category: BackupCategory.DAILY,
      timestamp: name,
      storageConnectionId,
      storageName: storageConnectionId,
      storageColor: '#84cc16',
    });
    const storageMock = () => ({
      deleteMany: jest.fn(async (keys: string[]) => ({ deleted: keys, errors: [] })),
    });

    beforeEach(() => {
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
    });

    it('applies one policy to the dumps of every storage and deletes each from its own storage', async () => {
      // The newest dump lives in S3, the old ones in R2: one timeline, one floor.
      mockBackupService.listStoredDumps.mockResolvedValue([
        dump('st-s3', 'new', 1),
        dump('st-r2', 'old-1', 40),
        dump('st-r2', 'old-2', 50),
      ]);
      const r2 = storageMock();
      const s3 = storageMock();
      mockStorageResolver.resolve.mockImplementation(async (id: string) =>
        id === 'st-r2' ? r2 : s3,
      );

      const result = await service.runCleanup({
        connectionSlug: 'app-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(result.deleted).toBe(2);
      expect(r2.deleteMany).toHaveBeenCalledWith([
        'app-db/daily/old-1.dump',
        'app-db/daily/old-2.dump',
      ]);
      expect(s3.deleteMany).not.toHaveBeenCalled();
      expect(mockBackupRepository.deleteByFileKeys).toHaveBeenCalledWith([
        'app-db/daily/old-1.dump',
        'app-db/daily/old-2.dump',
      ]);
    });

    it('protects a dump in use only in the storage the restore reads, or everywhere when unknown', async () => {
      mockBackupService.listStoredDumps.mockResolvedValue([
        dump('st-s3', 'new', 1),
        dump('st-r2', 'in-use', 40),
        dump('st-s3', 'in-use', 40),
        dump('st-r2', 'legacy', 45),
        dump('st-s3', 'legacy', 45),
      ]);
      mockRestoreRepository.findByStatus.mockImplementation(async (status: JobStatus) =>
        status === JobStatus.PENDING
          ? [
              { storageKey: 'app-db/daily/in-use.dump', storageConnectionId: 'st-r2' },
              { storageKey: 'app-db/daily/legacy.dump', storageConnectionId: null },
            ]
          : [],
      );

      const preview = await service.previewCleanup({
        connectionSlug: 'app-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(preview.items).toEqual([
        expect.objectContaining({ key: 'app-db/daily/in-use.dump', storageConnectionId: 'st-s3' }),
      ]);
    });

    it('reports the dumps of a storage it cannot open and still deletes from the others', async () => {
      mockBackupService.listStoredDumps.mockResolvedValue([
        dump('st-s3', 'new', 1),
        dump('st-gone', 'old-1', 40),
        dump('st-s3', 'old-2', 50),
      ]);
      const s3 = storageMock();
      mockStorageResolver.resolve.mockImplementation(async (id: string) => {
        if (id === 'st-gone') throw new Error('La conexión de almacenamiento "st-gone" no existe.');
        return s3;
      });

      const result = await service.runCleanup({
        connectionSlug: 'app-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(result.deleted).toBe(1);
      expect(result.errors).toEqual([
        { key: 'app-db/daily/old-1.dump', message: 'La conexión de almacenamiento "st-gone" no existe.' },
      ]);
      expect(mockBackupRepository.deleteByFileKeys).toHaveBeenCalledWith(['app-db/daily/old-2.dump']);
    });
  });

  describe('previewRetentionForConnection', () => {
    it('computes preview for each configured policy on a connection', async () => {
      mockConnectionsService.findBySlug.mockResolvedValue({ id: 'conn-1', slug: 'app-db' });
      mockRetentionPolicyRepo.find.mockResolvedValue([
        { connectionId: 'conn-1', category: BackupCategory.DAILY, retentionDays: 7 },
      ]);

      const mockDumps: EnrichedDump[] = [
        {
          key: 'app-db/daily/dump-1.dump',
          size: 15 * 1024 * 1024,
          lastModified: new Date(),
          etag: 'etag-1',
          connectionId: 'conn-1',
          connectionSlug: 'app-db',
          connectionName: 'App DB',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-09-25T00:00:00Z',
        },
      ];
      mockR2Service.list.mockResolvedValue(
        mockDumps.map((d) => ({ key: d.key, size: d.size, lastModified: d.lastModified, etag: d.etag })),
      );
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);

      const results = await service.previewRetentionForConnection('app-db');

      expect(results).toHaveLength(1);
      expect(results[0].category).toBe(BackupCategory.DAILY);
      expect(results[0].count).toBe(0);
      expect(results[0].protectedCount).toBe(1);
      // The newest dump is the protected floor: nothing is deletable, so nothing is listed.
      expect(results[0].candidates).toEqual([]);
      expect(results[0].totalCandidates).toBe(0);
    });
  });

  describe('prune: Coordinated Two-Stage Purge', () => {
    it('deletes from R2 first (dump + manifest) and then purges from control database on success', async () => {
      const now = Date.now();
      const mockDumps: EnrichedDump[] = [
        {
          key: 'main-db/daily/newest.dump',
          size: 5 * 1024 * 1024,
          lastModified: new Date(now),
          etag: 'etag-1',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-09-25T00:00:00Z',
        },
        {
          key: 'main-db/daily/old.dump',
          size: 50 * 1024 * 1024,
          lastModified: new Date(now - 40 * 24 * 60 * 60 * 1000),
          etag: 'etag-2',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-08-10T00:00:00Z',
        },
      ];

      mockBackupService.listStoredDumps.mockResolvedValue(mockDumps);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([
        { fileKey: 'main-db/daily/old.dump', id: 'job-old' },
      ]);
      mockBackupRepository.deleteByFileKeys.mockResolvedValue(1);

      const result = await service.runCleanup({
        connectionSlug: 'main-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(result.deleted).toBe(1);
      expect(result.freedMb).toBe(50);
      expect(result.errors).toEqual([]);

      // Stage 1: R2 deletions
      expect(mockR2Service.deleteMany).toHaveBeenCalledWith(['main-db/daily/old.dump']);
      expect(mockR2Service.deleteMany).toHaveBeenCalledWith(['main-db/daily/old.manifest.json']);
      expect(mockR2Service.delete).not.toHaveBeenCalled();

      // Stage 2: Database purge
      expect(mockBackupRepository.deleteByFileKeys).toHaveBeenCalledWith([
        'main-db/daily/old.dump',
      ]);
    });

    it('retains database row and records error when R2 dump deletion fails (zero orphaned state)', async () => {
      const now = Date.now();
      const mockDumps: EnrichedDump[] = [
        {
          key: 'main-db/daily/newest.dump',
          size: 5 * 1024 * 1024,
          lastModified: new Date(now),
          etag: 'etag-1',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-09-25T00:00:00Z',
        },
        {
          key: 'main-db/daily/failed-r2.dump',
          size: 20 * 1024 * 1024,
          lastModified: new Date(now - 40 * 24 * 60 * 60 * 1000),
          etag: 'etag-2',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-08-10T00:00:00Z',
        },
      ];

      mockBackupService.listStoredDumps.mockResolvedValue(mockDumps);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
      mockR2Service.deleteMany.mockResolvedValueOnce({
        deleted: [],
        errors: [{ key: 'main-db/daily/failed-r2.dump', message: 'R2 network timeout' }],
      });

      const result = await service.runCleanup({
        connectionSlug: 'main-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(result.deleted).toBe(0);
      expect(result.freedMb).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toEqual({
        key: 'main-db/daily/failed-r2.dump',
        message: 'R2 network timeout',
      });

      // Stage 2 must NOT delete the DB record if Stage 1 failed
      expect(mockBackupRepository.deleteByFileKeys).not.toHaveBeenCalled();
      // The manifest of a dump that is still in R2 is kept too.
      expect(mockR2Service.deleteMany).toHaveBeenCalledTimes(1);
    });

    it('retains database row when manifest deletion in R2 fails', async () => {
      const now = Date.now();
      const mockDumps: EnrichedDump[] = [
        {
          key: 'main-db/daily/newest.dump',
          size: 5 * 1024 * 1024,
          lastModified: new Date(now),
          etag: 'etag-1',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-09-25T00:00:00Z',
        },
        {
          key: 'main-db/daily/partial.dump',
          size: 10 * 1024 * 1024,
          lastModified: new Date(now - 40 * 24 * 60 * 60 * 1000),
          etag: 'etag-2',
          connectionId: 'conn-1',
          connectionSlug: 'main-db',
          connectionName: 'Main Database',
          dbType: 'postgres',
          category: BackupCategory.DAILY,
          timestamp: '2026-08-10T00:00:00Z',
        },
      ];

      mockBackupService.listStoredDumps.mockResolvedValue(mockDumps);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
      // Dump deletion succeeds, but manifest deletion fails
      mockR2Service.deleteMany
        .mockResolvedValueOnce({ deleted: ['main-db/daily/partial.dump'], errors: [] })
        .mockResolvedValueOnce({
          deleted: [],
          errors: [{ key: 'main-db/daily/partial.manifest.json', message: 'Manifest deletion error' }],
        });

      const result = await service.runCleanup({
        connectionSlug: 'main-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(result.deleted).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].key).toBe('main-db/daily/partial.manifest.json');
      expect(mockBackupRepository.deleteByFileKeys).not.toHaveBeenCalled();
    });
  });

  describe('prune: batch deletion invariants', () => {
    const dump = (key: string, ageDays: number): EnrichedDump => ({
      key,
      size: 10 * 1024 * 1024,
      lastModified: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000),
      etag: key,
      connectionId: 'conn-1',
      connectionSlug: 'main-db',
      connectionName: 'Main Database',
      dbType: 'postgres',
      category: BackupCategory.DAILY,
      timestamp: '2026-01-01T00:00:00Z',
    });

    it('never sends the protected floor or an in-use dump to R2 and purges only fully deleted rows', async () => {
      mockBackupService.listStoredDumps.mockResolvedValue([
        dump('main-db/daily/newest.dump', 0), // keep-last floor
        dump('main-db/daily/in-use.dump', 40), // pending restore source
        dump('main-db/daily/ok.dump', 41),
        dump('main-db/daily/denied.dump', 42),
      ]);
      mockRestoreRepository.findByStatus.mockImplementation(async (status: JobStatus) =>
        status === JobStatus.PENDING ? [{ storageKey: 'main-db/daily/in-use.dump' }] : [],
      );
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
      mockR2Service.deleteMany
        .mockResolvedValueOnce({
          deleted: ['main-db/daily/ok.dump'],
          errors: [{ key: 'main-db/daily/denied.dump', message: 'AccessDenied' }],
        })
        .mockResolvedValueOnce({ deleted: ['main-db/daily/ok.manifest.json'], errors: [] });

      const result = await service.runCleanup({
        connectionSlug: 'main-db',
        category: BackupCategory.DAILY,
        maxAgeDays: 30,
      });

      expect(mockR2Service.deleteMany).toHaveBeenNthCalledWith(1, [
        'main-db/daily/ok.dump',
        'main-db/daily/denied.dump',
      ]);
      expect(mockR2Service.deleteMany).toHaveBeenNthCalledWith(2, [
        'main-db/daily/ok.manifest.json',
      ]);
      expect(mockBackupRepository.deleteByFileKeys).toHaveBeenCalledWith(['main-db/daily/ok.dump']);
      expect(result.deleted).toBe(1);
      expect(result.errors).toEqual([{ key: 'main-db/daily/denied.dump', message: 'AccessDenied' }]);
    });
  });

  describe('previewRetentionForConnection with posted policies', () => {
    it('simulates the posted policies instead of the saved ones', async () => {
      mockConnectionsService.findBySlug.mockResolvedValue({ id: 'conn-1', slug: 'app-db' });
      // Nothing saved; the posted policy asks for 7 days on DAILY only.
      mockRetentionPolicyRepo.find.mockResolvedValue([]);
      mockR2Service.list.mockResolvedValue([
        { key: 'app-db/daily/new.dump', size: 1024 * 1024, lastModified: new Date(), etag: 'a' },
        {
          key: 'app-db/daily/old.dump',
          size: 2 * 1024 * 1024,
          lastModified: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          etag: 'b',
        },
      ]);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);

      const results = await service.previewRetentionForConnection('app-db', [
        { category: BackupCategory.DAILY, retentionDays: 7 },
        { category: BackupCategory.WEEKLY, retentionDays: null },
      ]);

      expect(results).toHaveLength(1);
      expect(results[0].category).toBe(BackupCategory.DAILY);
      expect(results[0].count).toBe(1);
      expect(results[0].candidates.map((c) => c.fileKey)).toEqual(['app-db/daily/old.dump']);
    });
  });

  describe('preview payload and R2 load', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const dumpObj = (n: number, ageDays: number) => ({
      key: `app-db/daily/d${String(n).padStart(3, '0')}.dump`,
      size: 1024 * 1024,
      lastModified: new Date(Date.now() - ageDays * DAY),
      etag: String(n),
    });

    beforeEach(() => {
      mockConnectionsService.findBySlug.mockResolvedValue({
        id: 'conn-1',
        slug: 'app-db',
        name: 'App DB',
        dbType: 'postgres',
      });
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
    });

    it('lists only deletable dumps, oldest first and capped, with the exact total', async () => {
      // 60 deletable dumps (40..99 days old), 5 within the window, plus the newest as floor.
      const deletable = Array.from({ length: 60 }, (_, i) => dumpObj(i, 40 + i));
      const kept = Array.from({ length: 5 }, (_, i) => dumpObj(100 + i, 1 + i));
      mockR2Service.list.mockResolvedValue([...deletable, ...kept]);

      const [item] = await service.previewRetentionForConnection('app-db', [
        { category: BackupCategory.DAILY, retentionDays: 30 },
      ]);

      expect(item.count).toBe(60);
      expect(item.totalCandidates).toBe(60);
      expect(item.totalBytes).toBe(60 * 1024 * 1024);
      expect(item.candidates).toHaveLength(50);
      expect(item.candidates.every((c) => !c.isProtected)).toBe(true);
      // Oldest first: the 99-day-old dump leads.
      expect(item.candidates[0].fileKey).toBe('app-db/daily/d059.dump');
      // Floor (newest) only: kept-in-window dumps are not counted as protected.
      expect(item.protectedCount).toBe(1);
    });

    it('lists R2 once for the whole connection, whatever the number of categories', async () => {
      mockR2Service.list.mockResolvedValue([
        dumpObj(1, 1),
        { ...dumpObj(2, 60), key: 'app-db/weekly/w1.dump' },
        { ...dumpObj(3, 2), key: 'app-db/weekly/w2.dump' },
        { ...dumpObj(4, 2), key: 'app-db/daily/d1.manifest.json' },
      ]);

      await service.previewRetentionForConnection('app-db', [
        { category: BackupCategory.DAILY, retentionDays: 7 },
        { category: BackupCategory.WEEKLY, retentionDays: 7 },
        { category: BackupCategory.MANUAL, retentionDays: 7 },
      ]);

      expect(mockR2Service.list).toHaveBeenCalledTimes(1);
      expect(mockR2Service.list).toHaveBeenCalledWith('app-db/');
      expect(mockRestoreRepository.findByStatus).toHaveBeenCalledTimes(2);
    });

    it('prunes every deletable dump of a run, not just the capped preview list', async () => {
      mockRetentionPolicyRepo.find.mockResolvedValue([
        { connectionId: 'conn-1', category: BackupCategory.DAILY, retentionDays: 30 },
      ]);
      const deletable = Array.from({ length: 60 }, (_, i) => dumpObj(i, 40 + i));
      mockR2Service.list.mockResolvedValue([dumpObj(100, 1), ...deletable]);

      const [result] = await service.runRetentionForConnection('app-db');

      expect(result.deleted).toBe(60);
      expect(mockR2Service.deleteMany.mock.calls[0][0]).toHaveLength(60);
      expect(mockBackupRepository.deleteByFileKeys.mock.calls[0][0]).toHaveLength(60);
    });
  });

  describe('retention run job (async)', () => {
    it('enqueues one run job per connection and returns its id', async () => {
      mockRetentionQueue.getJob.mockResolvedValue(undefined);
      mockRetentionQueue.add.mockResolvedValue({ id: 'retention-run-app-db', timestamp: 1700 });

      const result = await service.startRetentionRun('app-db');

      expect(result).toEqual({ jobId: 'retention-run-app-db' });
      // The stream exists before the worker starts, so a subscriber waits for events.
      expect(mockSseService.register).toHaveBeenCalledWith('retention-run-app-db-1700');
      expect(mockRetentionQueue.add).toHaveBeenCalledWith(
        RETENTION_RUN_JOB_NAME,
        { connectionSlug: 'app-db' },
        expect.objectContaining({ jobId: 'retention-run-app-db' }),
      );
    });

    it('returns the existing job instead of enqueuing a duplicate while one is active', async () => {
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-app-db',
        getState: jest.fn().mockResolvedValue('active'),
      });

      const result = await service.startRetentionRun('app-db');

      expect(result).toEqual({ jobId: 'retention-run-app-db' });
      expect(mockRetentionQueue.add).not.toHaveBeenCalled();
    });

    it('replaces a finished job of the same connection so a new run actually starts', async () => {
      const remove = jest.fn().mockResolvedValue(undefined);
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-app-db',
        getState: jest.fn().mockResolvedValue('completed'),
        remove,
      });
      mockRetentionQueue.add.mockResolvedValue({ id: 'retention-run-app-db' });

      await service.startRetentionRun('app-db');

      expect(remove).toHaveBeenCalled();
      expect(mockRetentionQueue.add).toHaveBeenCalledTimes(1);
    });

    it('answers 503 instead of running inline when the queue is unavailable', async () => {
      const noQueue = new MaintenanceService(
        mockBackupService as never,
        mockBackupRepository as never,
        mockStorageResolver as never,
        mockRestoreRepository as never,
        mockConnectionsService as never,
        mockManualRetentionRepo as never,
        mockRetentionPolicyRepo as never,
        mockDataSource as never,
        mockSseService as never,
      );

      await expect(noQueue.startRetentionRun('app-db')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('reports the per-category result of a completed run', async () => {
      const returnvalue = [
        { category: BackupCategory.DAILY, deleted: 3, freedMb: 12, errors: 0 },
      ];
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-app-db',
        data: { connectionSlug: 'app-db' },
        returnvalue,
        getState: jest.fn().mockResolvedValue('completed'),
      });

      const status = await service.getRetentionRunStatus('app-db', 'retention-run-app-db');

      expect(status).toEqual({
        jobId: 'retention-run-app-db',
        state: 'completed',
        result: returnvalue,
      });
    });

    it('reports the failure message of a failed run', async () => {
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-app-db',
        data: { connectionSlug: 'app-db' },
        failedReason: 'R2 unreachable',
        getState: jest.fn().mockResolvedValue('failed'),
      });

      const status = await service.getRetentionRunStatus('app-db', 'retention-run-app-db');

      expect(status).toEqual({
        jobId: 'retention-run-app-db',
        state: 'failed',
        error: 'R2 unreachable',
      });
    });

    it('streams the events of the run under its own stream id', async () => {
      const events$ = of({ type: 'progress', payload: { percent: 50 } });
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-app-db',
        timestamp: 1700,
        data: { connectionSlug: 'app-db' },
      });
      mockSseService.subscribe.mockReturnValue(events$);

      const stream = await service.streamRetentionRun('app-db', 'retention-run-app-db');

      expect(stream).toBe(events$);
      expect(mockSseService.subscribe).toHaveBeenCalledWith('retention-run-app-db-1700');
    });

    it('reports progress over every category before and while deleting', async () => {
      mockConnectionsService.findBySlug.mockResolvedValue({ id: 'conn-1', slug: 'app-db' });
      mockRetentionPolicyRepo.find.mockResolvedValue([
        { connectionId: 'conn-1', category: BackupCategory.DAILY, retentionDays: 7 },
        { connectionId: 'conn-1', category: BackupCategory.WEEKLY, retentionDays: 7 },
      ]);
      const old = (key: string) => ({
        key,
        size: 1024 * 1024,
        lastModified: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        etag: key,
      });
      const fresh = (key: string) => ({ key, size: 1, lastModified: new Date(), etag: key });
      mockR2Service.list.mockResolvedValue([
        fresh('app-db/daily/new.dump'),
        old('app-db/daily/a.dump'),
        old('app-db/daily/b.dump'),
        fresh('app-db/weekly/new.dump'),
        old('app-db/weekly/a.dump'),
      ]);
      mockRestoreRepository.findByStatus.mockResolvedValue([]);
      mockBackupRepository.findByFileKeys.mockResolvedValue([]);
      const progress: Array<[number, number]> = [];

      const results = await service.runRetentionForConnection('app-db', (done, total) =>
        progress.push([done, total]),
      );

      expect(progress).toEqual([
        [0, 3],
        [2, 3],
        [3, 3],
      ]);
      expect(results.map((r) => r.deleted)).toEqual([2, 1]);
    });

    it('does not expose a job that belongs to another connection', async () => {
      mockRetentionQueue.getJob.mockResolvedValue({
        id: 'retention-run-other',
        data: { connectionSlug: 'other' },
        getState: jest.fn().mockResolvedValue('active'),
      });

      await expect(
        service.getRetentionRunStatus('app-db', 'retention-run-other'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('BullMQ Retention Queue Integration', () => {
    it('enqueues retention task in BullMQ queue when available', async () => {
      mockRetentionQueue.add.mockResolvedValue({ id: 'job-retention-123' });

      const result = await service.enqueueRetention(
        'analytics-db',
        BackupCategory.WEEKLY,
        { maxAgeDays: 90 },
      );

      expect(result.enqueued).toBe(true);
      expect(result.jobId).toBe('job-retention-123');
      expect(mockRetentionQueue.add).toHaveBeenCalledWith(
        RETENTION_JOB_NAME,
        {
          connectionSlug: 'analytics-db',
          category: BackupCategory.WEEKLY,
          policy: { maxAgeDays: 90 },
        },
        { removeOnComplete: true },
      );
    });

    it('enqueues retention tasks during sweepRetention when queue is present', async () => {
      const mockQueryRunner = {
        connect: jest.fn().mockResolvedValue(undefined),
        release: jest.fn().mockResolvedValue(undefined),
      };
      mockDataSource.createQueryRunner.mockReturnValue(mockQueryRunner);
      mockDataSource.query
        .mockResolvedValueOnce([{ acquired: true }]) // advisory lock acquire
        .mockResolvedValueOnce([{ released: true }]); // advisory lock release

      mockConnectionsService.findAll.mockResolvedValue([
        { id: 'conn-1', slug: 'db-1', name: 'Database 1' },
      ]);
      mockRetentionPolicyRepo.find.mockResolvedValue([
        { connectionId: 'conn-1', category: BackupCategory.MANUAL, retentionDays: 14 },
      ]);
      mockRetentionQueue.add.mockResolvedValue({ id: 'sweep-job-1' });

      await service.sweepRetention();

      expect(mockRetentionQueue.add).toHaveBeenCalledWith(
        RETENTION_JOB_NAME,
        {
          connectionSlug: 'db-1',
          category: BackupCategory.MANUAL,
          policy: { maxAgeDays: 14 },
        },
        { removeOnComplete: true },
      );
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('sweeps every category with a retention period, not only manual dumps', async () => {
      const mockQueryRunner = {
        connect: jest.fn().mockResolvedValue(undefined),
        release: jest.fn().mockResolvedValue(undefined),
      };
      mockDataSource.createQueryRunner.mockReturnValue(mockQueryRunner);
      mockDataSource.query.mockResolvedValueOnce([{ acquired: true }]).mockResolvedValue([]);
      mockConnectionsService.findAll.mockResolvedValue([
        { id: 'conn-1', slug: 'db-1' },
        { id: 'conn-2', slug: 'db-2' },
      ]);
      mockRetentionPolicyRepo.find.mockResolvedValue([
        { connectionId: 'conn-1', category: BackupCategory.DAILY, retentionDays: 7 },
        { connectionId: 'conn-1', category: BackupCategory.HOURLY, retentionDays: null },
        { connectionId: 'conn-2', category: BackupCategory.WEEKLY, retentionDays: 30 },
        { connectionId: 'conn-gone', category: BackupCategory.DAILY, retentionDays: 1 },
      ]);
      mockRetentionQueue.add.mockResolvedValue({ id: 'sweep-job' });

      await service.sweepRetention();

      const enqueued = mockRetentionQueue.add.mock.calls.map(([, data]) => data);
      expect(enqueued).toEqual([
        { connectionSlug: 'db-1', category: BackupCategory.DAILY, policy: { maxAgeDays: 7 } },
        { connectionSlug: 'db-2', category: BackupCategory.WEEKLY, policy: { maxAgeDays: 30 } },
      ]);
    });
  });

  describe('overview and reconcile across storage connections', () => {
    const obj = (key: string, size = 1024 * 1024) => ({
      key,
      size,
      lastModified: new Date('2026-11-01T00:00:00Z'),
      etag: key,
    });
    const listed = (id: string, list: jest.Mock) => ({
      storageConnectionId: id,
      name: `Storage ${id}`,
      color: '#84cc16',
      provider: { list },
    });

    beforeEach(() => {
      mockConnectionsService.findAll.mockResolvedValue([{ slug: 'app-db', name: 'App DB' }]);
    });

    it('adds up every storage, per storage too, and names the ones it could not list', async () => {
      mockStorageResolver.resolveActive.mockResolvedValue([
        listed('st-r2', jest.fn().mockResolvedValue([obj('app-db/daily/a.dump'), obj('app-db/daily/a.manifest.json')])),
        listed('st-s3', jest.fn().mockResolvedValue([obj('app-db/manual/b.dump', 3 * 1024 * 1024)])),
        listed('st-down', jest.fn().mockRejectedValue(new Error('ECONNREFUSED'))),
      ]);

      const overview = await service.getStorageOverview();

      expect(overview.totalDumps).toBe(2);
      expect(overview.totalSizeMb).toBe(4);
      expect(overview.byConnection).toEqual([
        expect.objectContaining({ connectionSlug: 'app-db', count: 2, sizeMb: 4 }),
      ]);
      expect(overview.byStorage).toEqual([
        expect.objectContaining({ storageConnectionId: 'st-r2', count: 1, sizeMb: 1 }),
        expect.objectContaining({ storageConnectionId: 'st-s3', count: 1, sizeMb: 3 }),
      ]);
      expect(overview.unreachableStorages).toEqual(['Storage st-down']);
    });

    it('judges each backup against its own storage and never one it could not list', async () => {
      mockStorageResolver.resolveActive.mockResolvedValue([
        listed('st-r2', jest.fn().mockResolvedValue([
          obj('app-db/daily/kept.dump'),
          obj('app-db/daily/kept.manifest.json'),
          obj('app-db/daily/junk.dump'),
          obj('app-db/daily/lonely.manifest.json'),
        ])),
        listed('st-down', jest.fn().mockRejectedValue(new Error('ECONNREFUSED'))),
      ]);
      mockBackupRepository.findAll.mockResolvedValue({
        data: [
          { id: 'ok', status: JobStatus.COMPLETED, fileKey: 'app-db/daily/kept.dump', storageConnectionId: 'st-r2' },
          { id: 'gone', status: JobStatus.COMPLETED, fileKey: 'app-db/daily/gone.dump', storageConnectionId: 'st-r2' },
          { id: 'unlisted', status: JobStatus.COMPLETED, fileKey: 'app-db/daily/x.dump', storageConnectionId: 'st-down' },
          { id: 'legacy', status: JobStatus.COMPLETED, fileKey: 'app-db/daily/y.dump', storageConnectionId: null },
        ],
      });

      const preview = await service.reconcilePreview();

      expect(preview.staleDbRows).toEqual([
        { id: 'gone', fileKey: 'app-db/daily/gone.dump', storageConnectionId: 'st-r2' },
      ]);
      expect(preview.orphanDumps).toEqual([
        expect.objectContaining({ key: 'app-db/daily/junk.dump', storageConnectionId: 'st-r2', hasManifest: false }),
      ]);
      expect(preview.orphanManifests).toEqual([
        expect.objectContaining({ key: 'app-db/daily/lonely.manifest.json', storageConnectionId: 'st-r2' }),
      ]);
      expect(preview.unreachableStorages).toEqual(['Storage st-down']);
    });

    it('deletes orphans from the storage they were found in', async () => {
      const r2 = { list: jest.fn().mockResolvedValue([obj('app-db/daily/junk.dump')]), delete: jest.fn() };
      mockStorageResolver.resolveActive.mockResolvedValue([listed('st-r2', r2.list)]);
      mockStorageResolver.resolve.mockImplementation(async (id: string) =>
        id === 'st-r2' ? r2 : mockR2Service,
      );
      mockBackupRepository.findAll.mockResolvedValue({ data: [] });
      mockBackupRepository.deleteByIds.mockResolvedValue(0);

      const result = await service.reconcileRun();

      expect(r2.delete).toHaveBeenCalledWith('app-db/daily/junk.dump');
      expect(mockR2Service.delete).not.toHaveBeenCalled();
      expect(result).toEqual(
        expect.objectContaining({ dumpsDeleted: 1, unreachableStorages: [], errors: [] }),
      );
    });
  });

  describe('retention schedule', () => {
    it('reports the next daily sweep at 03:00 UTC, today or tomorrow', () => {
      expect(nextRetentionSweepAt(new Date('2026-12-02T02:59:00Z')).toISOString()).toBe(
        '2026-12-02T03:00:00.000Z',
      );
      expect(nextRetentionSweepAt(new Date('2026-12-02T03:00:00Z')).toISOString()).toBe(
        '2026-12-03T03:00:00.000Z',
      );
    });
  });

  describe('reconcilePreview read order (SEC-18)', () => {
    it('snapshots DB jobs before listing storages and ignores items finished after snapshotAt', async () => {
      const order: string[] = [];
      const future = new Date(Date.now() + 60_000);
      mockBackupRepository.findAll.mockImplementation(async () => {
        order.push('db');
        return {
          data: [
            {
              id: 'job-new',
              status: JobStatus.COMPLETED,
              fileKey: 'prod/manual/new.dump',
              storageConnectionId: 'st-r2',
              completedAt: future,
            },
          ],
          total: 1,
        };
      });
      const list = jest.fn().mockImplementation(async () => {
        order.push('storage');
        return [
          { key: 'prod/manual/just-uploaded.dump', size: 1024, lastModified: future, etag: 'e1' },
          { key: 'prod/manual/just-uploaded.manifest.json', size: 10, lastModified: future, etag: 'e2' },
          { key: 'prod/manual/early.manifest.json', size: 10, lastModified: future, etag: 'e3' },
        ];
      });
      mockStorageResolver.resolveActive.mockResolvedValue([
        { storageConnectionId: 'st-r2', name: 'R2', color: '#84cc16', provider: { list } },
      ]);

      const preview = await service.reconcilePreview();

      expect(order).toEqual(['db', 'storage']);
      expect(preview.staleDbRows).toEqual([]);
      expect(preview.orphanDumps).toEqual([]);
      expect(preview.orphanManifests).toEqual([]);
    });

    it('still reports orphans that were settled before the snapshot', async () => {
      const past = new Date(Date.now() - 60_000);
      mockBackupRepository.findAll.mockResolvedValue({ data: [], total: 0 });
      const list = jest.fn().mockResolvedValue([
        { key: 'prod/manual/old.dump', size: 1024, lastModified: past, etag: 'e1' },
        { key: 'prod/manual/lonely.manifest.json', size: 10, lastModified: past, etag: 'e2' },
      ]);
      mockStorageResolver.resolveActive.mockResolvedValue([
        { storageConnectionId: 'st-r2', name: 'R2', color: '#84cc16', provider: { list } },
      ]);

      const preview = await service.reconcilePreview();

      expect(preview.orphanDumps).toEqual([
        expect.objectContaining({ key: 'prod/manual/old.dump', hasManifest: false }),
      ]);
      expect(preview.orphanManifests).toEqual([
        expect.objectContaining({ key: 'prod/manual/lonely.manifest.json' }),
      ]);
    });
  });
});
