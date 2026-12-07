/**
 * Storage connection types. `StorageType` mirrors the backend enum
 * `apps/api/src/database/enums/storage-type.enum.ts`; keep them in sync.
 * Create/update/delete and test-result shapes arrive with their screens.
 */
export type StorageType = "r2" | "s3" | "local";

export interface StorageConnection {
  id: string;
  name: string;
  slug: string;
  storageType: StorageType;
  /** `#RRGGBB` the UI tells connections apart by. */
  color: string;
  isDefault: boolean;
  isActive: boolean;
  // Object storage (r2/s3); null for local. Secrets are never returned.
  endpoint: string | null;
  region: string | null;
  bucket: string | null;
  forcePathStyle: boolean;
  // Local; null for object storage.
  localPaths: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStorageConnectionDto {
  name: string;
  storageType: StorageType;
  color: string;
  isDefault?: boolean;
  endpoint?: string;
  region?: string;
  bucket?: string;
  forcePathStyle?: boolean;
  accessKey?: string;
  secretKey?: string;
  localPaths?: string[];
}

/**
 * A `PATCH /storage/:id` body; only the fields present are changed. `storageType`
 * is absent: a connection's type is fixed at creation. Blank secrets are left
 * out, which keeps the stored ones.
 */
export type UpdateStorageConnectionDto = Partial<Omit<CreateStorageConnectionDto, "storageType">>;

/** One local path's probe outcome; mirrors the API's `StoragePathTestResult`. */
export interface StoragePathTestResult {
  index: number;
  success: boolean;
  latencyMs?: number;
  error?: string;
}

/** A probe outcome. `error` is a curated message, never credentials or a raw SDK error. */
export interface StorageTestResult {
  success: boolean;
  latencyMs?: number;
  error?: string;
  /** Local only: every path tried; `success` is true only when all passed. */
  paths?: StoragePathTestResult[];
}
