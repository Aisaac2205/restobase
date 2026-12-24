import {
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Body,
  Query,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Sse,
  NotFoundException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RequirePermission } from '../../common/authorization';
import { CurrentUser, AuthUser } from '../../auth/decorators/current-user.decorator';
import { setAuditContext } from '../../common/audit/audit-context';
import { BackupService } from './backup.service';
import { SseService, SseEvent } from '../../shared/sse/sse.service';
import { CreateBackupDto } from './dto/create-backup.dto';
import { HistorySummaryQueryDto } from './dto/history-summary-query.dto';
import { ListEnrichedDumpsQueryDto } from './dto/list-enriched-dumps.query.dto';
import { ListHistoryQueryDto } from './dto/list-history-query.dto';
import { Environment } from '../../database/enums/environment.enum';

interface MessageEvent {
  data: string | object;
  id?: string;
  type?: string;
  retry?: number;
}

/**
 * The `/backups/r2*` paths still answer, as before, until the next minor
 * version: they are deprecated aliases of `/backups/stored*`, and say so in the
 * `Deprecation` and `Link` headers (RFC 9745 / RFC 8288).
 */
function markLegacyRoute(req: Request, res: Response, successor: string): void {
  if (!/\/backups\/r2(\/|\?|$)/.test(req.originalUrl ?? req.url)) return;
  res.setHeader('Deprecation', 'true');
  res.setHeader('Link', `</api/backups/${successor}>; rel="successor-version"`);
}

@Controller('backups')
@RequirePermission('dumps')
export class BackupController {
  constructor(
    private readonly service: BackupService,
    private readonly sseService: SseService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createBackup(
    @Body() dto: CreateBackupDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const result = await this.service.createBackup(dto, user);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: result.jobId,
      metadata: { fileKey: result.fileKey, connectionId: dto.connectionId },
    });
    return result;
  }

  // Literal routes must come before parameterized ones (:id)
  @Get('history/summary')
  getHistorySummary(@Query() query: HistorySummaryQueryDto) {
    return this.service.getHistorySummary(query);
  }

  @Get('history')
  getHistory(@Query() query: ListHistoryQueryDto) {
    return this.service.getHistory(query);
  }

  @Get(['stored/enriched', 'r2/enriched'])
  listEnrichedDumps(
    @Query() query: ListEnrichedDumpsQueryDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    markLegacyRoute(req, res, 'stored/enriched');
    return this.service.listStoredDumps(query.connectionSlug, query.category);
  }

  @Get(['stored', 'r2'])
  listAllStoredDumps(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    markLegacyRoute(req, res, 'stored');
    return this.service.listAllStoredDumps();
  }

  @Post('trigger/:connectionId')
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerManual(
    @Param('connectionId', ParseUUIDPipe) connectionId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const result = await this.service.triggerManual(connectionId, user);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: result.jobId,
      metadata: { fileKey: result.fileKey, connectionId },
    });
    return result;
  }

  @Post(':id/download-url')
  async getDownloadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const result = await this.service.getDownloadUrl(id);
    setAuditContext(req, {
      environment: Environment.PROD,
      metadata: { fileKey: result.fileKey },
    });
    return result;
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelBackup(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const result = await this.service.cancelBackup(id, user);
    setAuditContext(req, {
      environment: Environment.PROD,
      resourceId: id,
      metadata: { action: 'cancel' },
    });
    return result;
  }

  @Sse(':id/stream')
  async streamBackup(@Param('id', ParseUUIDPipe) id: string): Promise<Observable<MessageEvent>> {
    const job = await this.service.getBackupById(id);
    if (!job) {
      throw new NotFoundException(`Backup job con ID "${id}" no encontrado`);
    }

    return this.sseService.subscribe(id).pipe(
      map((event: SseEvent): MessageEvent => ({ data: event })),
    );
  }

  @Get()
  listBackups() {
    return this.service.listBackups();
  }

  @Get(':id')
  getBackupById(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getBackupById(id);
  }
}
