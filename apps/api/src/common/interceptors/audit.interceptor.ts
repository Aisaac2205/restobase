import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { Observable, catchError, from, map, mergeMap, throwError } from 'rxjs';
import { Repository } from 'typeorm';
import type {
  AuditOutcome,
  AuditSeverity,
} from '../../auth/audit/auth-audit-event';
import { AuthUser } from '../../auth/decorators/current-user.decorator';
import { getAuditContext } from '../audit/audit-context';
import { JsonRecord, redactSensitive } from '../sanitization/redact-sensitive';
import { AuditLogEntity } from '../../database/entities/audit-log.entity';
import { Environment } from '../../database/enums/environment.enum';
import { NotificationsService } from '../../modules/notifications/notifications.service';

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const AUDITED_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);
const VALID_ENVIRONMENTS = new Set<string>(Object.values(Environment));

function parseEnvironment(candidate: unknown): Environment | null {
  return typeof candidate === 'string' && VALID_ENVIRONMENTS.has(candidate)
    ? (candidate as Environment)
    : null;
}

function isAuthRoute(request: Request): boolean {
  const candidates = [request.originalUrl, request.path];
  return candidates.some(
    (url) =>
      typeof url === 'string' &&
      (url === '/api/auth' ||
        url.startsWith('/api/auth/') ||
        url.startsWith('/api/auth?')),
  );
}

function resolveClientIp(request: Request): string | null {
  const trustedIp = request.ip || request.socket?.remoteAddress;
  if (trustedIp) {
    return trustedIp;
  }
  const headerRealIp = request.headers?.['x-real-ip'];
  const rawRealIp = Array.isArray(headerRealIp) ? headerRealIp[0] : headerRealIp;
  return rawRealIp?.trim() || null;
}

function resolveUserAgent(request: Request): string | null {
  const headerUa = request.headers?.['user-agent'];
  const rawUa = Array.isArray(headerUa) ? headerUa[0] : headerUa;
  return rawUa?.trim() || null;
}

function resolveSeverity(params: {
  explicit?: AuditSeverity;
  method: string;
  path: string;
  resourceType: string;
  environment: Environment | null;
  outcome: AuditOutcome;
  statusCode?: number;
}): AuditSeverity {
  if (params.explicit) {
    return params.explicit;
  }

  if (params.method === 'DELETE' && params.environment === Environment.PROD) {
    return 'critical';
  }

  const isAuthorizationRejection =
    params.statusCode === 401 || params.statusCode === 403;
  const isSensitiveProdAction =
    params.environment === Environment.PROD &&
    (params.outcome === 'failure' ||
      params.path.endsWith('/download-url') ||
      (params.resourceType === 'MaintenanceController' &&
        params.method === 'POST'));

  if (
    params.method === 'DELETE' ||
    isAuthorizationRejection ||
    isSensitiveProdAction
  ) {
    return 'high';
  }

  if (
    params.outcome === 'failure' ||
    params.environment === Environment.PROD
  ) {
    return 'medium';
  }

  return 'low';
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly auditRepo: Repository<AuditLogEntity>,
    @Optional()
    private readonly notificationsService?: NotificationsService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // Better Auth routes (/api/auth/*) bypass Express JSON body parsing and
    // Nest session guards; Better Auth's own hooks record rich `auth.*` events.
    if (!AUDITED_METHODS.has(request.method) || isAuthRoute(request)) {
      return next.handle();
    }

    return next.handle().pipe(
      mergeMap((response) =>
        from(this.saveAuditLog(request, context, 'success')).pipe(
          map(() => response),
        ),
      ),
      catchError((error: unknown) => {
        if (error instanceof AuditTrailUnavailableException) {
          return throwError(() => error);
        }
        return from(
          this.saveAuditLog(request, context, 'failure', error),
        ).pipe(mergeMap(() => throwError(() => error)));
      }),
    );
  }

  private async saveAuditLog(
    request: AuthenticatedRequest,
    context: ExecutionContext,
    outcome: AuditOutcome,
    error?: unknown,
  ): Promise<void> {
    const user = request.user;
    const params = (request.params ?? {}) as Record<string, unknown>;
    const body =
      typeof request.body === 'object' &&
      request.body !== null &&
      !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : {};
    const query =
      typeof request.query === 'object' &&
      request.query !== null &&
      !Array.isArray(request.query)
        ? (request.query as Record<string, unknown>)
        : {};
    const ctx = getAuditContext(request);

    // Honor explicit controller context (including `null` for system-wide
    // settings). Otherwise accept only valid Environment enum values from
    // body/params and leave non-ERP mutations as `null` instead of stamping a
    // misleading `Environment.DEV` or passing unvalidated strings into the
    // PostgreSQL enum column.
    const env =
      ctx && 'environment' in ctx
        ? (ctx.environment ?? null)
        : (parseEnvironment(body['environment']) ??
          parseEnvironment(params['environment']));

    const paramId =
      (typeof params['id'] === 'string' && params['id']) ||
      (typeof params['connectionSlug'] === 'string' && params['connectionSlug']) ||
      (typeof params['connectionId'] === 'string' && params['connectionId']) ||
      undefined;
    const resourceId = ctx?.resourceId ?? paramId ?? 'unknown';
    const resourceType = context.getClass().name;
    const action = `${request.method} ${request.path}`;
    const username = user?.email ?? 'anonymous';
    const statusCode =
      error instanceof HttpException ? error.getStatus() : undefined;

    const severity = resolveSeverity({
      explicit: ctx?.severity,
      method: request.method,
      path: request.path ?? '',
      resourceType,
      environment: env,
      outcome,
      statusCode,
    });

    const baseMetadata: JsonRecord = {
      body: redactSensitive(body as JsonRecord),
      query: redactSensitive(query as JsonRecord),
    };
    if (statusCode !== undefined) {
      baseMetadata.statusCode = statusCode;
    }

    try {
      await this.auditRepo.save({
        action,
        userId: user?.id ?? 'anonymous',
        username,
        resourceType,
        resourceId,
        metadata: ctx?.metadata
          ? { ...baseMetadata, ...redactSensitive(ctx.metadata as JsonRecord) }
          : baseMetadata,
        environment: env,
        ipAddress: resolveClientIp(request),
        userAgent: resolveUserAgent(request),
        outcome,
        severity,
      });

      if (severity === 'high' || severity === 'critical') {
        void this.notificationsService?.notifyHighSeverityAudit({
          action,
          username,
          resourceType,
          resourceId,
          outcome,
        });
      }
    } catch (saveError) {
      this.logger.error(
        `Failed to save audit log for ${request.method} ${request.path}: ${
          saveError instanceof Error ? saveError.message : String(saveError)
        }`,
      );

      // Fail-closed for high/critical successful operations (such as issuing a
      // presigned PROD dump download URL): never deliver the response if the
      // audit trail could not record who performed the action.
      if (
        outcome === 'success' &&
        (severity === 'high' || severity === 'critical')
      ) {
        throw new AuditTrailUnavailableException();
      }
    }
  }
}

class AuditTrailUnavailableException extends ServiceUnavailableException {
  constructor() {
    super(
      'Audit trail unavailable: high-severity operation response blocked.',
    );
  }
}
