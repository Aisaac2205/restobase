import { ConnectionEntity } from '../../../database/entities/connection.entity';
import type { StorageProvider, StorageReplicaResult } from '../storage-provider.interface';

export interface BackupExecutionOptions {
  abortSignal?: AbortSignal;
  /** Where the dump goes: the provider of the job's storage connection. */
  storage: StorageProvider;
}

export interface BackupExecutionResult {
  fileSizeMb: number;
  sha256: string;
  bytes: number;
  /** Where the dump landed, when the storage keeps several copies. */
  replicas?: StorageReplicaResult[];
}

export interface BackupStrategy {
  execute(
    connection: ConnectionEntity,
    fileKey: string,
    metadata: Record<string, string> | undefined,
    options: BackupExecutionOptions,
  ): Promise<BackupExecutionResult>;
}


