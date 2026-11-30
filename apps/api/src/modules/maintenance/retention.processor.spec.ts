import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';
import { RetentionProcessor, RetentionJobPayload } from './retention.processor';
import { MaintenanceService } from './maintenance.service';
import { SseService } from '../../shared/sse/sse.service';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import { RETENTION_JOB_NAME, RETENTION_RUN_JOB_NAME } from './maintenance.constants';

describe('RetentionProcessor', () => {
  let processor: RetentionProcessor;

  const mockMaintenanceService = {
    applyRetention: jest.fn(),
    runRetentionForConnection: jest.fn(),
  };

  const mockSseService = { emit: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RetentionProcessor,
        { provide: MaintenanceService, useValue: mockMaintenanceService },
        { provide: SseService, useValue: mockSseService },
      ],
    }).compile();

    processor = module.get<RetentionProcessor>(RetentionProcessor);
  });

  it('delegates to maintenanceService.applyRetention when job name matches', async () => {
    mockMaintenanceService.applyRetention.mockResolvedValue({
      deleted: 2,
      freedMb: 100,
      errors: [],
    });

    const job = {
      id: 'job-1',
      name: RETENTION_JOB_NAME,
      data: {
        connectionSlug: 'finance-db',
        category: BackupCategory.DAILY,
        policy: { maxAgeDays: 14 },
      },
    } as Job<RetentionJobPayload>;

    const result = await processor.process(job);

    expect(result).toEqual({ deleted: 2, freedMb: 100, errors: [] });
    expect(mockMaintenanceService.applyRetention).toHaveBeenCalledWith(
      'finance-db',
      BackupCategory.DAILY,
      { maxAgeDays: 14 },
    );
  });

  describe('connection run job', () => {
    const job = {
      id: 'retention-run-finance-db',
      name: RETENTION_RUN_JOB_NAME,
      timestamp: 1700,
      data: { connectionSlug: 'finance-db' },
    } as unknown as Job<RetentionJobPayload>;
    const sseId = 'retention-run-finance-db-1700';

    it('streams progress and the per-category result, and returns it', async () => {
      const results = [{ category: BackupCategory.DAILY, deleted: 2, freedMb: 5, errors: 0 }];
      mockMaintenanceService.runRetentionForConnection.mockImplementation(
        async (_slug: string, onProgress: (done: number, total: number) => void) => {
          onProgress(1, 2);
          return results;
        },
      );

      const result = await processor.process(job);

      expect(result).toEqual(results);
      expect(mockSseService.emit).toHaveBeenNthCalledWith(1, sseId, {
        type: 'progress',
        payload: { percent: 50, processed: 1, total: 2 },
      });
      expect(mockSseService.emit).toHaveBeenNthCalledWith(2, sseId, {
        type: 'completed',
        payload: expect.objectContaining({ jobId: 'retention-run-finance-db', result: results }),
      });
      expect(mockMaintenanceService.applyRetention).not.toHaveBeenCalled();
    });

    it('streams the failure and rethrows so the job is marked failed', async () => {
      mockMaintenanceService.runRetentionForConnection.mockRejectedValue(new Error('R2 down'));

      await expect(processor.process(job)).rejects.toThrow('R2 down');

      expect(mockSseService.emit).toHaveBeenCalledWith(sseId, {
        type: 'failed',
        payload: { jobId: 'retention-run-finance-db', error: 'R2 down' },
      });
    });
  });

  it('returns undefined when job name does not match', async () => {
    const job = {
      id: 'job-2',
      name: 'unknown-job',
      data: {
        connectionSlug: 'finance-db',
        category: BackupCategory.DAILY,
        policy: { maxAgeDays: 14 },
      },
    } as Job<RetentionJobPayload>;

    const result = await processor.process(job);

    expect(result).toBeUndefined();
    expect(mockMaintenanceService.applyRetention).not.toHaveBeenCalled();
  });
});
