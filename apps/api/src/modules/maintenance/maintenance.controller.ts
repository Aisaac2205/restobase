import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Sse,
} from '@nestjs/common';
import { Request } from 'express';
import { map } from 'rxjs';

interface MessageEvent {
  data: string | object;
}
import { RequirePermission } from '../../common/authorization';
import { setAuditContext } from '../../common/audit/audit-context';
import { Environment } from '../../database/enums/environment.enum';
import { SseEvent } from '../../shared/sse/sse.service';
import { MaintenanceService } from './maintenance.service';
import { CleanupParamsDto } from './dto/cleanup-params.dto';
import { UpdateManualRetentionDto } from './dto/update-manual-retention.dto';
import {
  PreviewConnectionRetentionDto,
  UpdateConnectionRetentionDto,
} from './dto/update-connection-retention.dto';
import { DbHygieneQueryDto } from './dto/db-hygiene.query.dto';

@Controller('maintenance')
@RequirePermission('cleanup')
export class MaintenanceController {
  constructor(private readonly service: MaintenanceService) {}

  // Dry run: what an ad-hoc cleanup would remove. Read-only, no audit.
  @Get('cleanup/preview')
  previewCleanup(@Query() query: CleanupParamsDto) {
    return this.service.previewCleanup(query);
  }

  @Post('cleanup')
  async runCleanup(@Body() dto: CleanupParamsDto, @Req() req: Request) {
    const result = await this.service.runCleanup(dto);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: dto.connectionSlug ?? 'all',
      metadata: {
        connectionSlug: dto.connectionSlug,
        category: dto.category,
        keepLast: dto.keepLast,
        maxAgeDays: dto.maxAgeDays,
        maxTotalSizeMb: dto.maxTotalSizeMb,
        deleted: result.deleted,
        freedMb: result.freedMb,
        errors: result.errors.length,
      },
    });
    return result;
  }

  // --- Storage overview (read-only) ---

  @Get('storage/overview')
  getStorageOverview() {
    return this.service.getStorageOverview();
  }

  // --- DB hygiene: prune old FAILED job rows ---

  @Get('db/preview')
  previewDbHygiene(@Query() query: DbHygieneQueryDto) {
    return this.service.previewDbHygiene(query.olderThanDays);
  }

  @Post('db/cleanup')
  async runDbHygiene(@Body() dto: DbHygieneQueryDto, @Req() req: Request) {
    const result = await this.service.runDbHygiene(dto.olderThanDays);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: 'db-hygiene',
      metadata: { olderThanDays: dto.olderThanDays, deleted: result.deleted },
    });
    return result;
  }

  // --- Reconciliation (storage <-> DB drift) ---

  @Get('reconcile/preview')
  reconcilePreview() {
    return this.service.reconcilePreview();
  }

  @Post('reconcile')
  async reconcileRun(@Req() req: Request) {
    const result = await this.service.reconcileRun();
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: 'r2-reconcile',
      metadata: {
        dbRowsDeleted: result.dbRowsDeleted,
        manifestsDeleted: result.manifestsDeleted,
        dumpsDeleted: result.dumpsDeleted,
        untrackedKept: result.untrackedKept,
        unreachableStorages: result.unreachableStorages,
        errors: result.errors.length,
      },
    });
    return result;
  }

  // --- Global manual-dump retention policy ---

  @Get('retention/manual')
  getManualRetention() {
    return this.service.getManualRetention();
  }

  @Put('retention/manual')
  async updateManualRetention(
    @Body() dto: UpdateManualRetentionDto,
    @Req() req: Request,
  ) {
    const result = await this.service.updateManualRetention(dto);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: 'manual-retention',
      metadata: {
        enabled: result.enabled,
        keepLast: result.keepLast,
        maxAgeDays: result.maxAgeDays,
        maxTotalSizeMb: result.maxTotalSizeMb,
      },
    });
    return result;
  }

  // When the automatic retention sweep runs next. Declared before the
  // `:connectionSlug` routes so "schedule" is not read as a slug.
  @Get('retention/schedule')
  getRetentionSchedule() {
    return this.service.getRetentionSchedule();
  }

  // --- Per-connection retention policy ------------------------------------

  @Get('retention/:connectionSlug')
  getRetentionPolicies(@Param('connectionSlug') connectionSlug: string) {
    return this.service.getRetentionPolicies(connectionSlug);
  }

  @Put('retention/:connectionSlug')
  async updateRetentionPolicies(
    @Param('connectionSlug') connectionSlug: string,
    @Body() dto: UpdateConnectionRetentionDto,
    @Req() req: Request,
  ) {
    const result = await this.service.updateRetentionPolicies(
      connectionSlug,
      dto.policies,
    );
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: connectionSlug,
      metadata: {
        connectionSlug,
        policies: result.map((p) => ({
          category: p.category,
          retentionDays: p.retentionDays,
        })),
      },
    });
    return result;
  }

  // Dry run of the configuration on screen (posted, not necessarily saved).
  @Post('retention/:connectionSlug/preview')
  @HttpCode(200)
  previewRetentionForConnection(
    @Param('connectionSlug') connectionSlug: string,
    @Body() dto: PreviewConnectionRetentionDto,
  ) {
    return this.service.previewRetentionForConnection(connectionSlug, dto.policies);
  }

  // Asynchronous: enqueues the run and answers right away (proxy timeout is 60s).
  @Post('retention/:connectionSlug/run')
  @HttpCode(202)
  async runRetentionForConnection(
    @Param('connectionSlug') connectionSlug: string,
    @Req() req: Request,
  ) {
    const result = await this.service.startRetentionRun(connectionSlug);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: connectionSlug,
      metadata: { connectionSlug, jobId: result.jobId },
    });
    return result;
  }

  @Get('retention/:connectionSlug/run/:jobId')
  getRetentionRun(
    @Param('connectionSlug') connectionSlug: string,
    @Param('jobId') jobId: string,
  ) {
    return this.service.getRetentionRunStatus(connectionSlug, jobId);
  }

  // Live progress of a run. GET .../run/:jobId stays the source of truth
  // (page reloads, history that expired from the stream).
  @Sse('retention/:connectionSlug/run/:jobId/stream')
  async streamRetentionRun(
    @Param('connectionSlug') connectionSlug: string,
    @Param('jobId') jobId: string,
  ) {
    const events = await this.service.streamRetentionRun(connectionSlug, jobId);
    return events.pipe(map((event: SseEvent): MessageEvent => ({ data: event })));
  }
}
