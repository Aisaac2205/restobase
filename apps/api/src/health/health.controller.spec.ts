/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { TerminusModule, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import {
  StorageResolutionError,
  StorageResolver,
} from '../modules/storage/storage-resolver.service';

describe('HealthController', () => {
  let controller: HealthController;
  let mockDb: {
    pingCheck: jest.Mock;
  };
  let mockStorage: {
    checkHealth: jest.Mock;
  };
  let mockResolver: {
    resolveDefault: jest.Mock;
  };

  beforeEach(async () => {
    mockDb = {
      pingCheck: jest.fn().mockResolvedValue({ database: { status: 'up' } }),
    };
    mockStorage = {
      checkHealth: jest.fn().mockResolvedValue({ status: 'up', latencyMs: 25 }),
    };
    mockResolver = {
      resolveDefault: jest.fn().mockResolvedValue({
        storageConnectionId: 'st-default',
        name: 'Backups S3',
        color: '#84cc16',
        provider: mockStorage,
      }),
    };

    // The real Terminus: it decides between 200 and 503, which is what the
    // container healthcheck looks at.
    const module: TestingModule = await Test.createTestingModule({
      imports: [TerminusModule.forRoot({ logger: false })],
      controllers: [HealthController],
      providers: [{ provide: StorageResolver, useValue: mockResolver }],
    })
      .overrideProvider(TypeOrmHealthIndicator)
      .useValue(mockDb)
      .compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('reports the database and the default storage when both are up', async () => {
    const result = await controller.check();

    expect(mockDb.pingCheck).toHaveBeenCalledWith('database');
    expect(mockStorage.checkHealth).toHaveBeenCalled();
    expect(result.status).toBe('ok');
    expect(result.info).toMatchObject({
      database: { status: 'up' },
      storage: { status: 'up', name: 'Backups S3', latencyMs: 25 },
    });
  });

  it('reports the default storage degraded, non-fatally, when it is down', async () => {
    mockStorage.checkHealth.mockResolvedValueOnce({
      status: 'down',
      latencyMs: 500,
      error: 'network timeout',
    });

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.info).toMatchObject({
      database: { status: 'up' },
      storage: { status: 'down', degraded: true, error: 'network timeout' },
    });
  });

  it('reports degraded, non-fatally, when there is no default storage', async () => {
    mockResolver.resolveDefault.mockRejectedValueOnce(
      new StorageResolutionError('No hay almacenamiento predeterminado configurado.'),
    );

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.info).toMatchObject({
      storage: {
        status: 'down',
        degraded: true,
        error: 'No hay almacenamiento predeterminado configurado.',
      },
    });
  });

  it('answers 503 when the database is down', async () => {
    mockDb.pingCheck.mockResolvedValueOnce({ database: { status: 'down' } });

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
