import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Optional } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  RETENTION_QUEUE_NAME,
  RETENTION_JOB_NAME,
  RETENTION_RUN_JOB_NAME,
  retentionRunSseId,
} from './maintenance.constants';
import { MaintenanceService } from './maintenance.service';
import { SseService } from '../../shared/sse/sse.service';
import { BackupCategory } from '../../database/enums/backup-category.enum';
import {
  RetentionPolicy,
  CleanupResult,
  RetentionRunItem,
} from './interfaces/retention.interface';
import { NotificationsService } from '../notifications/notifications.service';

export interface RetentionJobPayload {
  connectionSlug: string;
  category: BackupCategory;
  policy: RetentionPolicy;
}

/** Payload of a per-connection run job: policies are read when it executes. */
export interface RetentionRunJobPayload {
  connectionSlug: string;
}

// Longer drain/stalled intervals cut idle Redis commands on pay-per-command
// plans (e.g. Upstash) without delaying new jobs (BZPOPMIN wakes immediately).
@Processor(RETENTION_QUEUE_NAME, {
  concurrency: 1,
  stalledInterval: 300_000,
  drainDelay: 30,
})
export class RetentionProcessor extends WorkerHost {
  private readonly logger = new Logger(RetentionProcessor.name);

  constructor(
    private readonly maintenanceService: MaintenanceService,
    private readonly sseService: SseService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {
    super();
  }

  async process(
    job: Job<RetentionJobPayload | RetentionRunJobPayload>,
  ): Promise<CleanupResult | RetentionRunItem[] | undefined> {
    if (job.name === RETENTION_RUN_JOB_NAME) {
      this.logger.log(`Processing retention run ${job.id} for "${job.data.connectionSlug}"`);
      return this.runConnectionRetention(job as Job<RetentionRunJobPayload>);
    }
    const data = job.data as RetentionJobPayload;
    this.logger.log(
      `Processing retention job ${job.id} for "${data.connectionSlug}" (${data.category})`,
    );
    if (job.name === RETENTION_JOB_NAME) {
      return this.maintenanceService.applyRetention(
        data.connectionSlug,
        data.category,
        data.policy,
      );
    }
    return undefined;
  }

  /** Runs the connection retention and streams progress and the outcome over SSE. */
  private async runConnectionRetention(
    job: Job<RetentionRunJobPayload>,
  ): Promise<RetentionRunItem[]> {
    const sseId = retentionRunSseId(String(job.id), job.timestamp);
    try {
      const result = await this.maintenanceService.runRetentionForConnection(
        job.data.connectionSlug,
        (processed, total) =>
          this.sseService.emit(sseId, {
            type: 'progress',
            payload: {
              percent: total === 0 ? 100 : Math.round((processed / total) * 100),
              processed,
              total,
            },
          }),
      );
      this.sseService.emit(sseId, {
        type: 'completed',
        payload: { jobId: String(job.id), completedAt: new Date(), result },
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.sseService.emit(sseId, {
        type: 'failed',
        payload: { jobId: String(job.id), error: message },
      });
      throw error;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<RetentionJobPayload> | undefined, error: Error): Promise<void> {
    // A manual run reports its failure to the UI through the status endpoint.
    if (!job || job.name === RETENTION_RUN_JOB_NAME) return;
    const attempts = job.opts?.attempts ?? 1;
    if (job.attemptsMade < attempts) return;

    await this.notificationsService?.notifyRetentionFailed({
      connectionSlug: job.data.connectionSlug,
      category: job.data.category,
      errorMessage: error.message,
    });
  }
}
