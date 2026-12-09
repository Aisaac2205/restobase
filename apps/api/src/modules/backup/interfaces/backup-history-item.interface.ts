import { Environment } from '../../../database/enums/environment.enum';
import { DbTypeEnum } from '../../../database/enums/db-type.enum';
import { JobStatus } from '../../../database/enums/job-status.enum';
import type { StorageReplica } from '../../../database/entities/backup-job.entity';

export interface BackupHistoryItem {
  id: string;
  connectionId: string;
  /** Null when the connection was deleted after the backup ran. */
  connectionName: string | null;
  environment: Environment;
  dbType: DbTypeEnum | null;
  status: JobStatus;
  fileKey: string | null;
  /** The storage connection the dump was written to; null for R2_* era jobs. */
  storageConnectionId?: string | null;
  /** Where the dump landed on a storage with several copies; null otherwise. */
  storageReplicas?: StorageReplica[] | null;
  fileSizeMb: number | null;
  sha256?: string | null;
  bytes?: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  errorMessage: string | null;
  triggeredBy: string;
  createdAt: Date;
}

