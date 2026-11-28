import { Body, Controller, Get, Post, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { RequirePermission } from '../../common/authorization';
import { setAuditContext } from '../../common/audit/audit-context';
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
    @Req() req: Request,
  ): Promise<NotificationSettingsResponse> {
    setAuditContext(req, {
      environment: null,
      resourceId: 'notification-settings',
    });
    return this.notificationsService.updateSettings(dto, user);
  }

  @Post('test')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  sendTestEmail(
    @Body() dto: SendTestEmailDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<SendTestEmailResponse> {
    setAuditContext(req, {
      environment: null,
      resourceId: 'notification-test',
    });
    return this.notificationsService.sendTestEmail(user, dto.to);
  }
}
