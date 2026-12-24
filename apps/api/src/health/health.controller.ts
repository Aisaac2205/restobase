import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
  HealthCheckResult,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/authorization/public.decorator';
import {
  ListedStorage,
  StorageResolutionError,
  StorageResolver,
} from '../modules/storage/storage-resolver.service';

// Probed directly by Docker and Kubernetes, which carry no session.
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly storageResolver: StorageResolver,
  ) {}

  @Get()
  @HealthCheck()
  async check(): Promise<HealthCheckResult> {
    const result = await this.health.check([() => this.db.pingCheck('database')]);
    const storage = await this.defaultStorage();
    // Added here instead of as an indicator: Terminus answers 503 as soon as one
    // indicator is `down`, whatever else it reports.
    return {
      ...result,
      info: { ...result.info, storage },
      details: { ...result.details, storage },
    };
  }

  /**
   * The default storage connection, where new backups go. Reported, never
   * fatal: an unreachable bucket (or no default at all) degrades backups but
   * must not make the orchestrator restart the API. A new installation has no
   * default until an admin adds one from the web app, which waits for the API.
   */
  private async defaultStorage(): Promise<HealthIndicatorResult[string]> {
    let resolved: ListedStorage;
    try {
      resolved = await this.storageResolver.resolveDefault();
    } catch (error) {
      if (!(error instanceof StorageResolutionError)) throw error;
      return { status: 'down', degraded: true, error: error.message };
    }
    const result = await resolved.provider.checkHealth();
    return {
      status: result.status === 'down' ? 'down' : 'up',
      degraded: result.status === 'down',
      name: resolved.name,
      latencyMs: result.latencyMs,
      error: result.error,
    };
  }
}
