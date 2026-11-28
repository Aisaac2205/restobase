import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { NotificationSettingsEntity } from '../../database/entities/notification-settings.entity';
import {
  EMAIL_PROVIDER,
  NOTIFICATIONS_QUEUE_NAME,
} from './notifications.constants';
import { ResendEmailProvider } from './providers/resend-email.provider';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([NotificationSettingsEntity]),
    BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE_NAME }),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsRepository,
    NotificationsService,
    NotificationsProcessor,
    {
      provide: EMAIL_PROVIDER,
      useClass: ResendEmailProvider,
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
