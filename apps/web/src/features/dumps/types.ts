import type { Connection } from "../connections/types";
import type { BackupCategory } from "@/types/backup.types";
import type { StorageType } from "../storage/types";

/** One copy of a dump on a storage that keeps several (a local path). */
export interface StorageReplica {
  index: number;
  path: string;
  success: boolean;
  error?: string;
}

export type { Connection };

export interface StoredDump {
  key: string;
  size: number;
  lastModified: string; // ISO date
  etag: string;
  connectionId: string;
  connectionSlug: string;
  connectionName: string;
  dbType: 'postgres' | 'mysql' | null;
  category: BackupCategory;
  timestamp: string;
  /** The storage connection the dump was found in (dump listings only). */
  storageConnectionId?: string;
  storageName?: string;
  storageColor?: string;
}

export type JobStatus = "pending" | "running" | "completed" | "failed";

export interface BackupJob {
  id: string;
  connectionId: string;
  /** Null when the connection was deleted after the backup ran. */
  connectionName: string | null;
  environment: string;
  dbType: "postgres" | "mysql" | null;
  status: JobStatus;
  fileKey: string | null;
  /** The storage connection the dump was written to; null for an old failed job that left no dump. */
  storageConnectionId?: string | null;
  storageName?: string | null;
  storageColor?: string | null;
  storageType?: StorageType | null;
  /** Where the dump landed on a storage with several copies; null otherwise. */
  storageReplicas?: StorageReplica[] | null;
  fileSizeMb: number | null;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  triggeredBy: string;
  createdAt: string;
}

export interface DumpsFilters {
  connectionId?: string;
  environment?: string;
  status?: JobStatus;
  from?: string;
  to?: string;
}

/** Server-paginated response shape matching PR #4 */
export interface PaginatedDumps {
  data: BackupJob[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BackupHistorySummaryTopConnection {
  id: string;
  name: string | null;
  count: number;
}

export interface BackupHistorySummary {
  total: number;
  totalSizeMb: number;
  lastBackupAt: string | null;
  topConnection: BackupHistorySummaryTopConnection | null;
}
