import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Optional } from '@nestjs/common';
import { Job } from 'bullmq';
import { RETENTION_QUEUE_NAME, RETENTION_JOB_NAME } from './maintenance.constants';
import { MaintenanceService } from './maintenance.service';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import { RetentionPolicy, CleanupResult } from './interfaces/retention.interface';
import { NotificationsService } from '../notifications/notifications.service';

export interface RetentionJobPayload {
  connectionSlug: string;
  category: BackupCategory;
  policy: RetentionPolicy;
}

@Processor(RETENTION_QUEUE_NAME, { concurrency: 1 })
export class RetentionProcessor extends WorkerHost {
  private readonly logger = new Logger(RetentionProcessor.name);

  constructor(
    private readonly maintenanceService: MaintenanceService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<RetentionJobPayload>): Promise<CleanupResult | undefined> {
    this.logger.log(
      `Processing retention job ${job.id} for "${job.data.connectionSlug}" (${job.data.category})`,
    );
    if (job.name === RETENTION_JOB_NAME) {
      return this.maintenanceService.applyRetention(
        job.data.connectionSlug,
        job.data.category,
        job.data.policy,
      );
    }
    return undefined;
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<RetentionJobPayload> | undefined, error: Error): Promise<void> {
    if (!job) return;
    const attempts = job.opts?.attempts ?? 1;
    if (job.attemptsMade < attempts) return;

    await this.notificationsService?.notifyRetentionFailed({
      connectionSlug: job.data.connectionSlug,
      category: job.data.category,
      errorMessage: error.message,
    });
  }
}
