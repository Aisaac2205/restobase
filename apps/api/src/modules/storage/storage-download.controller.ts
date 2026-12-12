import {
  Controller,
  ForbiddenException,
  Get,
  Logger,
  NotFoundException,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { posix } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Public } from '../../common/authorization/public.decorator';
import { verifyDownloadToken } from './download-token';
import { StorageResolver } from './storage-resolver.service';

/**
 * Serves a dump of a local storage through a short-lived signed link, the
 * filesystem's stand-in for an S3 presigned URL. Public on purpose: the browser
 * follows the link without the session, and the token alone (HMAC-signed, one
 * key of one connection, 15 minutes) is the authorization. Links are only minted
 * by `POST /backups/:id/download-url`, which requires the `dumps` permission.
 */
@Controller('downloads')
@Public()
export class StorageDownloadController {
  private readonly logger = new Logger(StorageDownloadController.name);

  constructor(private readonly resolver: StorageResolver) {}

  @Get('dump')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async dump(@Query('token') token: unknown, @Res() res: Response): Promise<void> {
    const claims = typeof token === 'string' ? verifyDownloadToken(token) : null;
    if (!claims) {
      throw new ForbiddenException('El enlace de descarga no es válido o ya venció.');
    }

    let source: Readable;
    let size: number | undefined;
    try {
      const storage = await this.resolver.resolve(claims.storageConnectionId);
      size = await storage.getObjectSize(claims.key);
      source = await storage.download(claims.key);
    } catch (error) {
      this.logger.warn(
        `Download of ${claims.key} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new NotFoundException('El dump ya no está disponible.');
    }

    const fileName = posix.basename(claims.key).replace(/[^\w.-]/g, '_') || 'backup.dump';
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (size !== undefined) res.setHeader('Content-Length', String(size));

    // Headers are already sent: a failure now can only cut the transfer short.
    await pipeline(source, res).catch((error: unknown) => {
      this.logger.warn(
        `Download of ${claims.key} was interrupted: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }
}
