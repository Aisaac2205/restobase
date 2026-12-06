import { Controller, Get, Inject } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
  HealthCheckResult,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/authorization/public.decorator';
import {
  STORAGE_PROVIDER,
  StorageProvider,
} from '../modules/backup/storage-provider.interface';

// Probed directly by Docker and Kubernetes, which carry no session.
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    @Inject(STORAGE_PROVIDER)
    private readonly r2Service: StorageProvider,
  ) {}

  @Get()
  @HealthCheck()
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.db.pingCheck('database'),
      async () => {
        const r2 = await this.r2Service.checkHealth();
        return {
          r2: {
            status: r2.status === 'down' ? 'down' : 'up',
            degraded: r2.status === 'down',
            latencyMs: r2.latencyMs,
            error: r2.error,
          },
        };
      },
    ]);
  }
}

