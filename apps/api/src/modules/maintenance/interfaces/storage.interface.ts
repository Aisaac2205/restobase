import { BackupCategory } from '../../../database/enums/backup-category.enum';

export interface StorageConnectionUsage {
  connectionSlug: string;
  connectionName: string;
  count: number;
  sizeMb: number;
  oldest: string | null; // ISO date of the oldest dump, or null
}

/** Dump usage of one storage connection. */
export interface StorageUsage {
  storageConnectionId: string;
  storageName: string;
  storageColor: string;
  count: number;
  sizeMb: number;
}

export interface StorageCategoryUsage {
  category: BackupCategory;
  count: number;
  sizeMb: number;
}

export interface StorageOverview {
  totalDumps: number;
  totalSizeMb: number;
  byConnection: StorageConnectionUsage[];
  byCategory: StorageCategoryUsage[];
  byStorage: StorageUsage[];
  /** Names of storage connections that could not be listed: left out of every total. */
  unreachableStorages: string[];
}
