import { ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { createConnection as createMysqlConnection, RowDataPacket } from 'mysql2/promise';
import { ConnectionEntity } from '../../database/entities/connection.entity';
import { DbTypeEnum } from '../../database/enums/db-type.enum';
import { sanitizeMessage } from '../../common/sanitization/sanitize-message';
import { ConnectionsRepository } from './connections.repository';

const FINGERPRINT_TIMEOUT_MS = 5000;

export function normalizeHost(host: string): string {
  return host.trim().replace(/\.+$/, '').toLowerCase();
}

function normalizeFingerprint(fingerprint: string): string {
  if (!fingerprint.startsWith(`${DbTypeEnum.MYSQL}:`)) {
    return fingerprint;
  }
  const slashIndex = fingerprint.indexOf('/');
  if (slashIndex === -1) return fingerprint;
  return `${fingerprint.slice(0, slashIndex + 1)}${fingerprint.slice(slashIndex + 1).toLowerCase()}`;
}

function parseControlDatabaseUrl(rawUrl: string | undefined): {
  host: string;
  port: number;
  database: string;
} | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!parsed.hostname || !database) return null;
    return {
      host: normalizeHost(parsed.hostname),
      port: parsed.port ? Number(parsed.port) : 5432,
      database,
    };
  } catch {
    return null;
  }
}

export interface ServerEndpoint {
  dbType: DbTypeEnum;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

/**
 * The environment label and the address of a connection are both typed by a
 * person. The server tells the truth: another host name, a pooler or a proxy
 * can reach the same PROD database under a QA label, but not under another
 * server identifier. The fingerprint is the server's identity plus the database
 * name it reports, so a different database on the same server stays allowed.
 */
@Injectable()
export class ServerFingerprintService {
  private readonly logger = new Logger(ServerFingerprintService.name);
  private controlFingerprintPromise: Promise<string | null> | null = null;

  constructor(
    private readonly repository: ConnectionsRepository,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  /** `<dbType>:<server id>/<database>`, or null when the server cannot be asked. */
  async read(endpoint: ServerEndpoint): Promise<string | null> {
    try {
      return endpoint.dbType === DbTypeEnum.MYSQL
        ? await this.readMysql(endpoint)
        : await this.readPostgres(endpoint);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Server fingerprint not available: ${sanitizeMessage(message)}`);
      return null;
    }
  }

  /**
   * Rejects any PostgreSQL target matching Restobase's own control database
   * (by DATABASE_URL tuple or, when provided, by live server fingerprint).
   */
  async assertNotControlDatabase(
    target: { dbType: DbTypeEnum; host: string; port: number; database: string },
    resolvedFingerprint?: string | null,
  ): Promise<void> {
    if (target.dbType !== DbTypeEnum.POSTGRES) return;

    const controlUrl = parseControlDatabaseUrl(process.env.DATABASE_URL);
    if (
      controlUrl &&
      normalizeHost(target.host) === controlUrl.host &&
      target.port === controlUrl.port &&
      target.database === controlUrl.database
    ) {
      throw new ForbiddenException(
        'No se permite apuntar a la base de datos de control de Restobase.',
      );
    }

    if (resolvedFingerprint) {
      const controlFp = await this.getControlFingerprint();
      if (controlFp && resolvedFingerprint === controlFp) {
        throw new ForbiddenException(
          'No se permite apuntar a la base de datos de control de Restobase.',
        );
      }
    }
  }

  private getControlFingerprint(): Promise<string | null> {
    if (!this.controlFingerprintPromise) {
      this.controlFingerprintPromise = this.readControlFingerprint();
    }
    return this.controlFingerprintPromise;
  }

  private async readControlFingerprint(): Promise<string | null> {
    if (!this.dataSource || typeof this.dataSource.query !== 'function') {
      return null;
    }
    try {
      const rows = await this.dataSource.query<Array<{ system_identifier: string; db: string }>>(
        'SELECT system_identifier::text AS system_identifier, current_database() AS db FROM pg_control_system()',
      );
      if (!rows?.[0]?.system_identifier || !rows[0].db) return null;
      return `${DbTypeEnum.POSTGRES}:${rows[0].system_identifier}/${rows[0].db}`;
    } catch {
      return null;
    }
  }

  /**
   * Refuses a target that is a PROD database or Restobase's own control DB,
   * whatever its label or address. Fails closed if any active PROD connection
   * of the engine lacks a resolved fingerprint or the target cannot be identified.
   */
  async assertNotProduction(target: ConnectionEntity): Promise<void> {
    await this.assertNotControlDatabase(target);

    const prods = await this.fingerprintedProds(target.dbType);
    const controlFp =
      target.dbType === DbTypeEnum.POSTGRES ? await this.getControlFingerprint() : null;

    if (prods.length === 0 && !controlFp) return;

    const fingerprint = await this.read(target);
    if (fingerprint === null) {
      if (prods.length > 0) {
        throw new ForbiddenException(
          'No se pudo verificar la identidad del servidor destino, y hay conexiones de producción registradas. Se rechaza la restauración.',
        );
      }
      return;
    }

    if (controlFp && fingerprint === controlFp) {
      throw new ForbiddenException(
        'No se permite apuntar a la base de datos de control de Restobase.',
      );
    }

    const normalizedTargetFp = normalizeFingerprint(fingerprint);
    const clash = prods.find(
      (prod) =>
        prod.serverFingerprint !== null &&
        normalizeFingerprint(prod.serverFingerprint) === normalizedTargetFp,
    );
    if (clash) {
      throw new ForbiddenException(
        `El destino es la misma base de datos que la conexión de producción "${clash.name}".`,
      );
    }
  }

  /** PROD connections of an engine with a fingerprint, failing closed if any active PROD cannot be resolved. */
  private async fingerprintedProds(dbType: DbTypeEnum): Promise<ConnectionEntity[]> {
    const prods = await this.repository.findActiveProd(dbType);
    for (const prod of prods) {
      if (prod.serverFingerprint) continue;
      const fingerprint = await this.read(prod);
      if (fingerprint) {
        await this.repository.saveServerFingerprint(prod.id, fingerprint);
        prod.serverFingerprint = fingerprint;
      }
    }
    const unresolved = prods.find((prod) => !prod.serverFingerprint);
    if (unresolved) {
      throw new ForbiddenException(
        `No se pudo verificar la huella de la conexión de producción "${unresolved.name}". Se rechaza la restauración por seguridad.`,
      );
    }
    return prods;
  }

  private async readPostgres(endpoint: ServerEndpoint): Promise<string> {
    const client = new Client({
      host: endpoint.host,
      port: endpoint.port,
      database: endpoint.database,
      user: endpoint.username,
      password: endpoint.password,
      connectionTimeoutMillis: FINGERPRINT_TIMEOUT_MS,
    });
    // An error on an idle socket would otherwise reach the process as an uncaughtException.
    client.on('error', () => undefined);
    try {
      await client.connect();
      const { rows } = await client.query<{ system_identifier: string; db: string }>(
        'SELECT system_identifier::text AS system_identifier, current_database() AS db FROM pg_control_system()',
      );
      return `${DbTypeEnum.POSTGRES}:${rows[0].system_identifier}/${rows[0].db}`;
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  private async readMysql(endpoint: ServerEndpoint): Promise<string> {
    const conn = await createMysqlConnection({
      host: endpoint.host,
      port: endpoint.port,
      database: endpoint.database,
      user: endpoint.username,
      password: endpoint.password,
      connectTimeout: FINGERPRINT_TIMEOUT_MS,
    });
    conn.on('error', () => undefined);
    try {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT @@server_uuid AS uuid, DATABASE() AS db',
      );
      return `${DbTypeEnum.MYSQL}:${rows[0].uuid}/${String(rows[0].db).toLowerCase()}`;
    } finally {
      await conn.end().catch(() => undefined);
    }
  }
}
