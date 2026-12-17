import type { ConfigService } from '@nestjs/config';

/** What an S3-compatible provider (R2, S3, self-hosted) needs to reach one bucket. */
export interface S3StorageConfig {
  endpoint: string;
  /** Null for R2, which takes `auto`. */
  region?: string | null;
  bucket: string;
  accessKey: string;
  secretKey: string;
  forcePathStyle: boolean;
}

/**
 * The deprecated `R2_*` configuration (loaded as `r2.*`), or null when any
 * required part is missing. Read by the legacy seed, the env-built provider and
 * the resolver's fallback for jobs that predate storage connections.
 */
export function readLegacyR2Config(config: ConfigService): S3StorageConfig | null {
  const endpoint = config.get<string>('r2.endpoint');
  const bucket = config.get<string>('r2.bucket');
  const accessKey = config.get<string>('r2.accessKey');
  const secretKey = config.get<string>('r2.secretKey');
  if (!endpoint || !bucket || !accessKey || !secretKey) return null;
  return {
    endpoint,
    region: null,
    bucket,
    accessKey,
    secretKey,
    forcePathStyle: config.get<boolean>('r2.forcePathStyle', false),
  };
}
