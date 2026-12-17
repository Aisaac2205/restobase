/** Result of probing one local destination path of a `local` connection. */
export interface StoragePathTestResult {
  /** Position of the path in the connection's `localPaths`. */
  index: number;
  success: boolean;
  latencyMs?: number;
  /** A curated message; never a raw filesystem error or a path's contents. */
  error?: string;
}

/**
 * Result of a test-connection probe. For object storage it reports one reachable
 * bucket; for local it reports every path tried (`paths`) and `success` is true
 * only when all of them passed. `error` is always a curated message — it never
 * carries credentials, a signed request, or a raw SDK/filesystem error.
 */
export interface StorageTestResult {
  success: boolean;
  latencyMs?: number;
  error?: string;
  paths?: StoragePathTestResult[];
}
