import { hostname, userInfo } from 'node:os';
import { Logger } from '@nestjs/common';
import { Pool } from 'pg';

export interface InstanceGuardQueryResult {
  rows: ReadonlyArray<Record<string, unknown>>;
}

export interface InstanceGuardConnection {
  query(
    sql: string,
    params?: readonly unknown[],
  ): Promise<InstanceGuardQueryResult>;
  close(): Promise<void>;
}

export interface VerifyInstanceEnvironmentOptions {
  databaseUrl?: string;
  nodeEnv?: string;
  allowDevAgainstProd?: boolean;
  hostname?: string;
  osUsername?: string;
  connect?: (url: string) => InstanceGuardConnection;
  logger?: Pick<Logger, 'log' | 'warn' | 'error'>;
}

export interface InstanceEnvironmentStatus {
  isProductionInstance: boolean;
}

const STAMP_PRODUCTION_SQL = `
  INSERT INTO "instance_metadata" ("id", "environment", "updatedAt")
  VALUES ('default', 'production', now())
  ON CONFLICT ("id") DO UPDATE
  SET "environment" = 'production', "updatedAt" = now()
`;

const SELECT_INSTANCE_ENV_SQL = `
  SELECT "environment" FROM "instance_metadata" WHERE "id" = 'default'
`;

const INSERT_BREAK_GLASS_AUDIT_SQL = `
  INSERT INTO "audit_logs" (
    "action", "userId", "username", "resourceType", "resourceId",
    "metadata", "environment", "ipAddress", "userAgent", "outcome", "severity"
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
`;

function defaultConnect(connectionString: string): InstanceGuardConnection {
  const pool = new Pool({ connectionString, max: 1 });
  return {
    query: async (sql, params) => {
      const result = await pool.query(sql, params ? [...params] : undefined);
      return { rows: result.rows as Record<string, unknown>[] };
    },
    close: () => pool.end(),
  };
}

function safeOsUsername(): string {
  try {
    return userInfo().username || 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Verifies that a non-production Node process (`NODE_ENV !== 'production'`) is
 * not accidentally pointing at a PostgreSQL database stamped as `'production'`.
 *
 * - Booting with `NODE_ENV=production` stamps `instance_metadata` as `'production'`.
 * - Booting with any other `NODE_ENV` against a `'production'` database aborts
 *   startup unless `ALLOW_DEV_AGAINST_PROD_DB=true` is explicitly set, in which
 *   case a high-severity break-glass audit event MUST be persisted first
 *   (fail-closed: if the audit insert fails, startup still aborts).
 */
export async function verifyInstanceEnvironment(
  options: VerifyInstanceEnvironmentOptions = {},
): Promise<InstanceEnvironmentStatus> {
  const databaseUrl = (
    options.databaseUrl ??
    process.env.DATABASE_URL ??
    ''
  ).trim();
  if (!databaseUrl) {
    return { isProductionInstance: false };
  }

  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const allowOverride =
    options.allowDevAgainstProd ??
    process.env.ALLOW_DEV_AGAINST_PROD_DB === 'true';
  const connect = options.connect ?? defaultConnect;
  const logger = options.logger ?? new Logger('InstanceGuard');

  const conn = connect(databaseUrl);
  try {
    if (nodeEnv === 'production') {
      await conn.query(STAMP_PRODUCTION_SQL);
      return { isProductionInstance: true };
    }

    const { rows } = await conn.query(SELECT_INSTANCE_ENV_SQL);
    const recordedEnv = rows[0]?.environment;

    if (recordedEnv !== 'production') {
      return { isProductionInstance: false };
    }

    if (!allowOverride) {
      throw new Error(
        `Refusing to start with NODE_ENV="${nodeEnv}" against a database marked as "production" in instance_metadata. ` +
          'Use a dedicated development database, set NODE_ENV=production, or set ALLOW_DEV_AGAINST_PROD_DB=true for an audited break-glass session.',
      );
    }

    const host = options.hostname ?? hostname();
    const osUser = options.osUsername ?? safeOsUsername();

    // Fail-closed: if the break-glass override cannot be recorded in audit_logs,
    // the exception propagates and prevents the server from starting.
    await conn.query(INSERT_BREAK_GLASS_AUDIT_SQL, [
      'system.dev-against-prod-override',
      'system',
      `${osUser}@${host}`,
      'System',
      'instance_metadata',
      JSON.stringify({
        nodeEnv,
        hostname: host,
        osUsername: osUser,
      }),
      'prod',
      null,
      `node/${process.version} (${process.platform})`,
      'success',
      'high',
    ]);

    logger.warn(
      `ALLOW_DEV_AGAINST_PROD_DB=true active: running NODE_ENV="${nodeEnv}" against a production database (${osUser}@${host}). High-severity audit event recorded.`,
    );

    return { isProductionInstance: true };
  } finally {
    await conn.close();
  }
}
