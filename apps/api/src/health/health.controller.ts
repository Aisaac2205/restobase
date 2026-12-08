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
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.db.pingCheck('database'),
      async (): Promise<HealthIndicatorResult> => ({ storage: await this.defaultStorage() }),
    ]);
  }

  /**
   * The default storage connection, where new backups go. Reported, never
   * fatal: an unreachable bucket (or no default at all) degrades backups but
   * must not make the orchestrator restart the API.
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
