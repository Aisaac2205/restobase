import {
  InstanceGuardConnection,
  verifyInstanceEnvironment,
} from './verify-instance-environment';

function createFakeConnection(
  recordedEnvironment: string | null = null,
  failAuditInsert = false,
): {
  conn: InstanceGuardConnection;
  queries: Array<{ sql: string; params?: readonly unknown[] }>;
  closed: () => boolean;
} {
  let isClosed = false;
  const queries: Array<{ sql: string; params?: readonly unknown[] }> = [];

  const conn: InstanceGuardConnection = {
    query: jest.fn(async (sql: string, params?: readonly unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO "audit_logs"') && failAuditInsert) {
        throw new Error('audit_logs insert rejected');
      }
      if (sql.includes('SELECT "environment"')) {
        return {
          rows: recordedEnvironment ? [{ environment: recordedEnvironment }] : [],
        };
      }
      return { rows: [] };
    }),
    close: jest.fn(async () => {
      isClosed = true;
    }),
  };

  return { conn, queries, closed: () => isClosed };
}

describe('verifyInstanceEnvironment', () => {
  const silentLogger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stamps instance_metadata as production when booting with NODE_ENV=production', async () => {
    const { conn, queries, closed } = createFakeConnection();

    const status = await verifyInstanceEnvironment({
      databaseUrl: 'postgres://app:pass@db:5432/restobase',
      nodeEnv: 'production',
      connect: () => conn,
      logger: silentLogger,
    });

    expect(status).toEqual({ isProductionInstance: true });
    expect(queries).toHaveLength(1);
    expect(queries[0].sql).toContain('INSERT INTO "instance_metadata"');
    expect(closed()).toBe(true);
  });

  it('allows development boot when database is not marked as production', async () => {
    const { conn, closed } = createFakeConnection(null);

    const status = await verifyInstanceEnvironment({
      databaseUrl: 'postgres://app:pass@localhost:5432/restobase_dev',
      nodeEnv: 'development',
      connect: () => conn,
      logger: silentLogger,
    });

    expect(status).toEqual({ isProductionInstance: false });
    expect(closed()).toBe(true);
  });

  it('aborts boot when NODE_ENV=development targets a production database without override', async () => {
    const { conn, closed } = createFakeConnection('production');

    await expect(
      verifyInstanceEnvironment({
        databaseUrl: 'postgres://app:pass@prod-db:5432/restobase',
        nodeEnv: 'development',
        allowDevAgainstProd: false,
        connect: () => conn,
        logger: silentLogger,
      }),
    ).rejects.toThrow(/Refusing to start with NODE_ENV="development"/);

    expect(closed()).toBe(true);
  });

  it('records a high-severity audit event when ALLOW_DEV_AGAINST_PROD_DB=true is used', async () => {
    const { conn, queries, closed } = createFakeConnection('production');

    const status = await verifyInstanceEnvironment({
      databaseUrl: 'postgres://app:pass@prod-db:5432/restobase',
      nodeEnv: 'development',
      allowDevAgainstProd: true,
      hostname: 'dev-laptop',
      osUsername: 'isaac',
      connect: () => conn,
      logger: silentLogger,
    });

    expect(status).toEqual({ isProductionInstance: true });
    const auditInsert = queries.find((q) => q.sql.includes('INSERT INTO "audit_logs"'));
    expect(auditInsert).toBeDefined();
    expect(auditInsert?.params).toContain('system.dev-against-prod-override');
    expect(auditInsert?.params).toContain('isaac@dev-laptop');
    expect(auditInsert?.params).toContain('high');
    expect(silentLogger.warn).toHaveBeenCalledTimes(1);
    expect(closed()).toBe(true);
  });

  it('fails closed if the break-glass audit insert fails, refusing to start un-audited', async () => {
    const { conn, closed } = createFakeConnection('production', true);

    await expect(
      verifyInstanceEnvironment({
        databaseUrl: 'postgres://app:pass@prod-db:5432/restobase',
        nodeEnv: 'development',
        allowDevAgainstProd: true,
        connect: () => conn,
        logger: silentLogger,
      }),
    ).rejects.toThrow('audit_logs insert rejected');

    expect(closed()).toBe(true);
  });
});
