import { Test, TestingModule } from '@nestjs/testing';
import { Request } from 'express';
import { of, lastValueFrom } from 'rxjs';
import { MaintenanceController } from './maintenance.controller';
import { MaintenanceService } from './maintenance.service';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import { getAuditContext } from '../../common/audit/audit-context';

describe('MaintenanceController', () => {
  let controller: MaintenanceController;

  const mockMaintenanceService = {
    previewCleanup: jest.fn(),
    runCleanup: jest.fn(),
    getStorageOverview: jest.fn(),
    previewDbHygiene: jest.fn(),
    runDbHygiene: jest.fn(),
    reconcilePreview: jest.fn(),
    reconcileRun: jest.fn(),
    getManualRetention: jest.fn(),
    updateManualRetention: jest.fn(),
    getRetentionPolicies: jest.fn(),
    updateRetentionPolicies: jest.fn(),
    previewRetentionForConnection: jest.fn(),
    startRetentionRun: jest.fn(),
    getRetentionRunStatus: jest.fn(),
    streamRetentionRun: jest.fn(),
  };

  const createMockRequest = (): Request =>
    ({
      headers: {},
      rawHeaders: [],
      body: {},
      params: {},
      query: {},
    }) as unknown as Request;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MaintenanceController],
      providers: [
        { provide: MaintenanceService, useValue: mockMaintenanceService },
      ],
    }).compile();

    controller = module.get<MaintenanceController>(MaintenanceController);
  });

  it('previewCleanup returns enriched dry-run simulation', async () => {
    const expected = {
      items: [],
      count: 2,
      totalBytes: 25000000,
      totalSizeMb: 23.84,
      protectedCount: 1,
      candidates: [
        {
          fileKey: 'db/manual/d1.dump',
          sizeBytes: 15000000,
          lastModified: '2026-09-20T00:00:00.000Z',
          category: BackupCategory.MANUAL,
          reason: 'exceeds_max_age',
          jobId: 'job-1',
          isProtected: false,
        },
      ],
    };
    mockMaintenanceService.previewCleanup.mockResolvedValue(expected);

    const query = {
      connectionSlug: 'db',
      category: BackupCategory.MANUAL,
      maxAgeDays: 30,
    };
    const result = await controller.previewCleanup(query);

    expect(result).toEqual(expected);
    expect(mockMaintenanceService.previewCleanup).toHaveBeenCalledWith(query);
  });

  it('runCleanup executes coordinated purge and records audit context', async () => {
    mockMaintenanceService.runCleanup.mockResolvedValue({
      deleted: 1,
      freedMb: 15,
      errors: [],
    });

    const req = createMockRequest();
    const dto = {
      connectionSlug: 'db',
      category: BackupCategory.MANUAL,
      maxAgeDays: 30,
    };
    const result = await controller.runCleanup(dto, req);

    expect(result).toEqual({ deleted: 1, freedMb: 15, errors: [] });
    expect(mockMaintenanceService.runCleanup).toHaveBeenCalledWith(dto);
    expect(getAuditContext(req)?.resourceId).toBe('db');
  });

  it('previewRetentionForConnection simulates the posted policies', async () => {
    const expected = [
      {
        category: BackupCategory.DAILY,
        count: 1,
        totalBytes: 10485760,
        totalSizeMb: 10,
        protectedCount: 1,
        candidates: [],
      },
    ];
    mockMaintenanceService.previewRetentionForConnection.mockResolvedValue(expected);
    const policies = [{ category: BackupCategory.DAILY, retentionDays: 7 }];

    const result = await controller.previewRetentionForConnection('app-db', { policies });

    expect(result).toEqual(expected);
    expect(mockMaintenanceService.previewRetentionForConnection).toHaveBeenCalledWith(
      'app-db',
      policies,
    );
  });

  it('runRetentionForConnection enqueues the run and returns the job id', async () => {
    mockMaintenanceService.startRetentionRun.mockResolvedValue({ jobId: 'retention-run-app-db' });

    const req = createMockRequest();
    const result = await controller.runRetentionForConnection('app-db', req);

    expect(result).toEqual({ jobId: 'retention-run-app-db' });
    expect(mockMaintenanceService.startRetentionRun).toHaveBeenCalledWith('app-db');
    expect(getAuditContext(req)?.resourceId).toBe('app-db');
  });

  it('getRetentionRun returns the job status', async () => {
    const status = { jobId: 'j1', state: 'active' };
    mockMaintenanceService.getRetentionRunStatus.mockResolvedValue(status);

    const result = await controller.getRetentionRun('app-db', 'j1');

    expect(result).toEqual(status);
    expect(mockMaintenanceService.getRetentionRunStatus).toHaveBeenCalledWith('app-db', 'j1');
  });
  it('streamRetentionRun wraps the run events as SSE messages', async () => {
    const event = { type: 'progress', payload: { percent: 40 } };
    mockMaintenanceService.streamRetentionRun.mockResolvedValue(of(event));

    const stream = await controller.streamRetentionRun('app-db', 'j1');

    expect(await lastValueFrom(stream)).toEqual({ data: event });
    expect(mockMaintenanceService.streamRetentionRun).toHaveBeenCalledWith('app-db', 'j1');
  });
});
