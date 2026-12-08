import { ConnectionEntity } from '../../../database/entities/connection.entity';
import type { StorageProvider } from '../storage-provider.interface';

export interface BackupExecutionOptions {
  abortSignal?: AbortSignal;
  /**
   * Where the dump goes: the provider of the job's storage connection. The
   * injected `STORAGE_PROVIDER` is only a fallback until it is removed (4f).
   */
  storage?: StorageProvider;
}

export interface BackupExecutionResult {
  fileSizeMb: number;
  sha256: string;
  bytes: number;
}

export interface BackupStrategy {
  execute(
    connection: ConnectionEntity,
    fileKey: string,
    metadata?: Record<string, string>,
    options?: BackupExecutionOptions,
  ): Promise<BackupExecutionResult>;
}


