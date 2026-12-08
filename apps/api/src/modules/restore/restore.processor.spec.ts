/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { RestoreProcessor, RestoreJobPayload } from './restore.processor';
import { RestoreService } from './restore.service';
import { Job } from 'bullmq';

describe('RestoreProcessor', () => {
  let processor: RestoreProcessor;
  let mockRestoreService: {
    executeRestoreAsync: jest.Mock;
  };

  beforeEach(async () => {
    mockRestoreService = {
      executeRestoreAsync: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RestoreProcessor,
        { provide: RestoreService, useValue: mockRestoreService },
      ],
    }).compile();

    processor = module.get<RestoreProcessor>(RestoreProcessor);
  });

  it('delegates execution of queued restore job to RestoreService', async () => {
    const mockPayload: RestoreJobPayload = {
      jobId: 'restore-123',
      dto: {
        targetConnectionId: 'conn-1',
        sourceBackupId: 'backup-1',
        isDryRun: false,
      },
      user: {
        id: 'user-1',
        email: 'admin@restobase.dev',
        name: 'Admin',
        role: 'admin',
      },
      leaseToken: 'lease-token-123',
    };

    const mockJob = {
      data: mockPayload,
    } as unknown as Job<RestoreJobPayload>;

    await processor.process(mockJob);

    expect(mockRestoreService.executeRestoreAsync).toHaveBeenCalledWith(
      'restore-123',
      mockPayload.dto,
      mockPayload.user,
      'lease-token-123',
    );
  });

  it('reads the dump key of a restore queued before r2Key was renamed', async () => {
    const legacyJob = {
      data: {
        jobId: 'restore-legacy',
        dto: { targetConnectionId: 'conn-1', r2Key: 'billing/manual/a.dump', isDryRun: false },
        user: { id: 'user-1', email: 'admin@restobase.dev', name: 'Admin', role: 'admin' },
        leaseToken: 'lease-token-legacy',
      },
    } as unknown as Job<RestoreJobPayload>;

    await processor.process(legacyJob);

    expect(mockRestoreService.executeRestoreAsync).toHaveBeenCalledWith(
      'restore-legacy',
      expect.objectContaining({ storageKey: 'billing/manual/a.dump' }),
      expect.anything(),
      'lease-token-legacy',
    );
  });
});
