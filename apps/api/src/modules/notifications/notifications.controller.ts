import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequirePermission } from '../../common/authorization';
import {
  AuthUser,
  CurrentUser,
} from '../../auth/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import {
  NotificationSettingsResponse,
  SendTestEmailResponse,
} from './interfaces/notification-events.interface';
import { UpdateNotificationSettingsDto } from './dto/update-notification-settings.dto';
import { SendTestEmailDto } from './dto/send-test-email.dto';

@ApiTags('notifications')
@Controller('notifications')
@RequirePermission('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('settings')
  getSettings(): Promise<NotificationSettingsResponse> {
    return this.notificationsService.getSettingsWithStatus();
  }

  @Put('settings')
  updateSettings(
    @Body() dto: UpdateNotificationSettingsDto,
    @CurrentUser() user: AuthUser,
  ): Promise<NotificationSettingsResponse> {
    return this.notificationsService.updateSettings(dto, user);
  }

  @Post('test')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  sendTestEmail(
    @Body() dto: SendTestEmailDto,
    @CurrentUser() user: AuthUser,
  ): Promise<SendTestEmailResponse> {
    return this.notificationsService.sendTestEmail(user, dto.to);
  }
}
