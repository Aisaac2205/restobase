import {
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Body,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Request } from 'express';
import { RequirePermission } from '../../common/authorization';
import { CurrentUser, AuthUser } from '../../auth/decorators/current-user.decorator';
import { setAuditContext } from '../../common/audit/audit-context';
import { ConnectionsService } from '../connections/connections.service';
import { RestoreService } from './restore.service';
import { CreateRestoreDto } from './dto/create-restore.dto';
import { DryRunResult } from './interfaces/dry-run-result.interface';

@Controller('restores')
@RequirePermission('restore')
export class RestoreController {
  constructor(
    private readonly service: RestoreService,
    private readonly connectionsService: ConnectionsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createRestore(
    @Body() dto: CreateRestoreDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<{ jobId: string; dryRunResult?: DryRunResult }> {
    // Resolve target environment BEFORE running createRestore so a rejected
    // restore attempt against PROD is still audited under Environment.PROD.
    const connection = await this.connectionsService.findById(dto.targetConnectionId);
    setAuditContext(req, {
      environment: connection.environment,
      resourceId: dto.targetConnectionId,
      metadata: {
        targetConnectionId: dto.targetConnectionId,
        sourceBackupId: dto.sourceBackupId,
        storageKey: dto.storageKey,
        storageConnectionId: dto.storageConnectionId,
        isDryRun: dto.isDryRun,
      },
    });
    const result = await this.service.createRestore(dto, user);
    setAuditContext(req, {
      resourceId: result.jobId,
    });
    return result;
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelRestore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const existingJob = await this.service.getRestoreById(id).catch(() => null);
    setAuditContext(req, {
      environment: existingJob?.targetEnvironment ?? null,
      resourceId: id,
      metadata: { action: 'cancel' },
    });
    return this.service.cancelRestore(id, user);
  }

  @Get()
  listRestores() {
    return this.service.listRestores();
  }

  @Get(':id')
  getRestoreById(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getRestoreById(id);
  }
}
