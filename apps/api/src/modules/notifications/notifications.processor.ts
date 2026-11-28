import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  EMAIL_PROVIDER,
  NOTIFICATIONS_QUEUE_NAME,
} from './notifications.constants';
import {
  EmailMessage,
  EmailProvider,
} from './interfaces/email-provider.interface';

export interface SendEmailJobPayload extends EmailMessage {
  eventType: string;
}

// Notifications are low-frequency background alerts, not latency-critical jobs:
// longer drain/stalled intervals minimize idle Redis commands on managed plans.
@Processor(NOTIFICATIONS_QUEUE_NAME, {
  concurrency: 2,
  stalledInterval: 300_000,
  drainDelay: 30,
})
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: EmailProvider,
  ) {
    super();
  }

  async process(job: Job<SendEmailJobPayload>): Promise<void> {
    if (!this.emailProvider.isConfigured()) {
      this.logger.debug(
        `Skipping email job ${job.id} (${job.data.eventType}): email provider is not configured.`,
      );
      return;
    }

    const result = await this.emailProvider.send({
      to: job.data.to,
      subject: job.data.subject,
      html: job.data.html,
      text: job.data.text,
    });

    this.logger.log(
      `Delivered notification "${job.data.eventType}" to ${job.data.to.length} recipient(s) (id=${result.id})`,
    );
  }
}
