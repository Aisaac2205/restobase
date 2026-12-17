/// <reference types="jest" />
import { EventEmitter } from 'events';
import { MySQLBackupStrategy } from './mysql-backup.strategy';
import { ConnectionEntity } from '../../../database/entities/connection.entity';
import type { StorageProvider } from '../storage-provider.interface';
import { ConfigService } from '@nestjs/config';

jest.mock('child_process');

const { spawn } = jest.requireMock('child_process');

type MockChildProcess = EventEmitter & {
  stdout: EventEmitter & { pipe: jest.Mock };
  stderr: EventEmitter;
  kill: jest.Mock;
};

describe('MySQLBackupStrategy', () => {
  let mockR2Service: jest.Mocked<Partial<StorageProvider>>;

  const mockConnection = {
    id: 'conn-mysql-1',
    name: 'MySQL Production DB',
    host: 'localhost',
    port: 3306,
    username: 'root',
    database: 'prod_mysql_db',
    password: 'secret',
  } as ConnectionEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    mockR2Service = {
      upload: jest.fn().mockResolvedValue(undefined),
    };
  });

  it('uses default timeout of 1,800,000 ms when ConfigService is not provided', () => {
    const strategy = new MySQLBackupStrategy();
    expect((strategy as unknown as { timeoutMs: number }).timeoutMs).toBe(1_800_000);
  });

  it('reads BACKUP_TIMEOUT_MS from ConfigService when provided', () => {
    const mockConfigService = {
      get: jest.fn().mockReturnValue(3_600_000),
    } as unknown as ConfigService;

    const strategy = new MySQLBackupStrategy(mockConfigService);
    expect((strategy as unknown as { timeoutMs: number }).timeoutMs).toBe(3_600_000);
  });

  it('spawns mysqldump with safe transactional flags and uploads to storage', async () => {
    const strategy = new MySQLBackupStrategy();

    const mockProc = new EventEmitter() as MockChildProcess;
    mockProc.stdout = Object.assign(new EventEmitter(), { pipe: jest.fn() });
    mockProc.stderr = new EventEmitter();
    mockProc.kill = jest.fn();

    spawn.mockReturnValueOnce(mockProc);

    const executePromise = strategy.execute(mockConnection, 'backups/test-mysql.dump', undefined, {
      storage: mockR2Service as StorageProvider,
    });

    mockProc.emit('close', 0);

    const result = await executePromise;

    expect(spawn).toHaveBeenCalledWith(
      'mysqldump',
      [
        '-h', 'localhost',
        '-P', '3306',
        '-u', 'root',
        '--routines',
        '--triggers',
        '--events',
        '--single-transaction',
        '--no-tablespaces',
        '--set-gtid-purged=OFF',
        '--default-character-set=utf8mb4',
        '--',
        'prod_mysql_db',
      ],
      expect.objectContaining({
        env: expect.objectContaining({ MYSQL_PWD: 'secret' }),
      }),
    );
    const spawnedEnv = spawn.mock.calls[0][2].env as Record<string, string | undefined>;
    expect(spawnedEnv.ENCRYPTION_KEY).toBeUndefined();
    expect(result).toHaveProperty('sha256');
    expect(result).toHaveProperty('fileSizeMb');
    expect(result).toHaveProperty('bytes');
  });

  it('rejects option-like database names before spawning mysqldump', async () => {
    const strategy = new MySQLBackupStrategy();

    await expect(
      strategy.execute(
        { ...mockConnection, database: '--host=prod' } as ConnectionEntity,
        'backups/bad.dump',
        undefined,
        { storage: mockR2Service as StorageProvider },
      ),
    ).rejects.toThrow();
    expect(spawn).not.toHaveBeenCalled();
  });
});
