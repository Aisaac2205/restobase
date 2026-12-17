import { CleanupError } from './retention.interface';

export interface StaleDbRow {
  id: string;
  fileKey: string;
  storageConnectionId: string;
}

/** An object found in a storage connection that no backup row accounts for. */
export interface StoredObjectRef {
  key: string;
  storageConnectionId: string;
  storageName: string;
}

export interface OrphanDump extends StoredObjectRef {
  /** A dump with a manifest but no DB row is a complete, restorable backup. */
  hasManifest: boolean;
}

export interface ReconcilePreview {
  /** COMPLETED job rows whose dump is gone from their storage — stale, safe to remove. */
  staleDbRows: StaleDbRow[];
  /** `.manifest.json` objects with no `.dump` sibling — junk, safe to remove. */
  orphanManifests: StoredObjectRef[];
  /** `.dump` objects with no DB row (hasManifest distinguishes junk from restorable). */
  orphanDumps: OrphanDump[];
  /**
   * Names of storage connections that could not be listed. They are left out:
   * none of their backups is marked stale and nothing in them is deleted.
   */
  unreachableStorages: string[];
}

export interface ReconcileResult {
  dbRowsDeleted: number;
  manifestsDeleted: number;
  /** Only orphan dumps WITHOUT a manifest (failed uploads) are deleted. */
  dumpsDeleted: number;
  /** Orphan dumps WITH a manifest — kept intact because they are restorable. */
  untrackedKept: number;
  /** Storage connections left out because they could not be listed. */
  unreachableStorages: string[];
  errors: CleanupError[];
}
