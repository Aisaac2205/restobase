import { ConnectionEntity } from '../../../database/entities/connection.entity';
import type { StorageProvider } from '../storage-provider.interface';

export interface BackupExecutionOptions {
  abortSignal?: AbortSignal;
  /** Where the dump goes: the provider of the job's storage connection. */
  storage: StorageProvider;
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
    metadata: Record<string, string> | undefined,
    options: BackupExecutionOptions,
  ): Promise<BackupExecutionResult>;
}


