import { BackupCategory } from '../../../database/enums/backup-category.enum';

export interface EnrichedDump {
  key: string;
  size: number;
  lastModified: Date;
  etag: string;
  connectionId: string;
  connectionSlug: string;
  connectionName: string;
  dbType: 'postgres' | 'mysql' | null;
  category: BackupCategory;
  timestamp: string; // parsed from filename
}

/** A dump together with the storage connection it was found in. */
export interface StoredDump extends EnrichedDump {
  storageConnectionId: string;
  storageName: string;
  storageColor: string;
}
