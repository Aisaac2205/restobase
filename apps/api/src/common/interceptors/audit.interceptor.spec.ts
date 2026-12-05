import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Request } from 'express';
import { firstValueFrom, of, throwError } from 'rxjs';
import { Repository } from 'typeorm';
import { AuditInterceptor } from './audit.interceptor';
import { setAuditContext } from '../audit/audit-context';
import { AuditLogEntity } from '../../database/entities/audit-log.entity';
import { Environment } from '../../database/enums/environment.enum';
import { NotificationsService } from '../../modules/notifications/notifications.service';

interface SavedAuditLog {
  action: string;
  userId: string;
  username: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  environment: Environment | null;
  ipAddress: string | null;
  userAgent: string | null;
  outcome: 'success' | 'failure';
  severity: 'low' | 'medium' | 'high' | 'critical';
}

function buildRequest(overrides: Partial<Request> = {}): Request {
  return {
    method: 'POST',
    path: '/connections',
    originalUrl: '/api/connections',
    headers: {},
    params: {},
    query: {},
    body: {},
    ...overrides,
  } as Request;
}

function buildContext(request: Request): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getClass: () => ({ name: 'ConnectionsController' }),
  } as ExecutionContext;
}

describe('AuditInterceptor', () => {
  let saved: SavedAuditLog[];
  let interceptor: AuditInterceptor;

  const nextHandler: CallHandler = { handle: () => of({ id: 'created' }) };

  beforeEach(() => {
    saved = [];
    const repo = {
      save: jest.fn((entity: SavedAuditLog) => {
        saved.push(entity);
        return Promise.resolve(entity);
      }),
    } as unknown as Repository<AuditLogEntity>;
    interceptor = new AuditInterceptor(repo);
  });

  it('redacts sensitive keys inside ctx.metadata before persisting', async () => {
    const request = buildRequest();
    setAuditContext(request, {
      environment: Environment.DEV,
      resourceId: 'conn-1',
      metadata: { targetConnectionId: 'conn-1', password: 'hunter2' },
    });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved).toHaveLength(1);
    expect(saved[0].metadata).toMatchObject({
      targetConnectionId: 'conn-1',
      password: '[REDACTED]',
    });
  });

  it('redacts sensitive keys nested deep inside ctx.metadata', async () => {
    const request = buildRequest();
    setAuditContext(request, {
      metadata: { connection: { host: 'db.internal', credential: { apiKey: 'live-key' } } },
    });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved[0].metadata).toMatchObject({
      connection: { host: 'db.internal', credential: '[REDACTED]' },
    });
  });

  it('still redacts the request body as it did before', async () => {
    const request = buildRequest({ body: { name: 'erp-prod', password: 'hunter2' } });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved[0].metadata['body']).toEqual({
      name: 'erp-prod',
      password: '[REDACTED]',
    });
  });

  it('does not audit read-only methods', async () => {
    const request = buildRequest({ method: 'GET' });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved).toHaveLength(0);
  });

  it('skips /api/auth/* routes so AuthController never writes duplicate anonymous/dev rows', async () => {
    const request = buildRequest({
      method: 'POST',
      path: '/api/auth/sign-in/email',
      originalUrl: '/api/auth/sign-in/email',
    });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved).toHaveLength(0);
  });

  it('leaves environment null instead of fabricating DEV and rejects invalid enum values from body', async () => {
    const request = buildRequest({
      body: { name: 'probe', environment: 'malicious-not-an-enum' },
      ip: '127.0.0.1',
      headers: { 'user-agent': 'Vitest/1.0' },
    });

    await firstValueFrom(interceptor.intercept(buildContext(request), nextHandler));

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      environment: null,
      ipAddress: '127.0.0.1',
      userAgent: 'Vitest/1.0',
      outcome: 'success',
      severity: 'low',
    });
  });

  it('records failed mutations as outcome=failure with statusCode and dispatches high-severity alerts', async () => {
    const notifyHighSeverityAudit = jest.fn().mockResolvedValue(undefined);
    const repo = {
      save: jest.fn((entity: SavedAuditLog) => {
        saved.push(entity);
        return Promise.resolve(entity);
      }),
    } as unknown as Repository<AuditLogEntity>;
    const withNotifications = new AuditInterceptor(
      repo,
      { notifyHighSeverityAudit } as unknown as NotificationsService,
    );

    const request = buildRequest({
      method: 'PATCH',
      path: '/connections/conn-prod',
      headers: { 'x-real-ip': '203.0.113.55', 'user-agent': 'curl/8.5' },
    });
    setAuditContext(request, {
      environment: Environment.PROD,
      resourceId: 'conn-prod',
    });

    const failingHandler: CallHandler = {
      handle: () => throwError(() => new ForbiddenException('PROD is immutable')),
    };

    await expect(
      firstValueFrom(withNotifications.intercept(buildContext(request), failingHandler)),
    ).rejects.toThrow(ForbiddenException);

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      environment: Environment.PROD,
      outcome: 'failure',
      severity: 'high',
      ipAddress: '203.0.113.55',
      userAgent: 'curl/8.5',
      metadata: expect.objectContaining({ statusCode: 403 }),
    });
    expect(notifyHighSeverityAudit).toHaveBeenCalledWith({
      action: 'PATCH /connections/conn-prod',
      username: 'anonymous',
      resourceType: 'ConnectionsController',
      resourceId: 'conn-prod',
      outcome: 'failure',
    });
  });

  it('prefers Express req.ip over a spoofed x-real-ip header', async () => {
    const request = buildRequest({
      method: 'POST',
      path: '/connections',
      ip: '198.51.100.42',
      headers: { 'x-real-ip': '203.0.113.99' },
    });

    const okHandler: CallHandler = { handle: () => of({ ok: true }) };
    await firstValueFrom(interceptor.intercept(buildContext(request), okHandler));

    expect(saved[0].ipAddress).toBe('198.51.100.42');
  });

  it('fails closed (503) on high/critical operations when audit_logs write fails, withholding the response', async () => {
    const failingRepo = {
      save: jest.fn().mockRejectedValue(new Error('audit_logs write failed')),
    } as unknown as Repository<AuditLogEntity>;
    const strictInterceptor = new AuditInterceptor(failingRepo);

    const request = buildRequest({
      method: 'POST',
      path: '/backups/backup-prod-1/download-url',
    });
    setAuditContext(request, {
      environment: Environment.PROD,
      resourceId: 'backup-prod-1',
    });

    const sensitiveResponse: CallHandler = {
      handle: () => of({ url: 'https://r2.signed.url/prod.dump' }),
    };

    await expect(
      firstValueFrom(strictInterceptor.intercept(buildContext(request), sensitiveResponse)),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('remains fail-open on low-severity operations when audit_logs write fails', async () => {
    const failingRepo = {
      save: jest.fn().mockRejectedValue(new Error('transient db glitch')),
    } as unknown as Repository<AuditLogEntity>;
    const lenientInterceptor = new AuditInterceptor(failingRepo);

    const request = buildRequest({
      method: 'POST',
      path: '/connections',
    });
    setAuditContext(request, {
      environment: Environment.DEV,
      resourceId: 'conn-dev-1',
    });

    await expect(
      firstValueFrom(lenientInterceptor.intercept(buildContext(request), nextHandler)),
    ).resolves.toEqual({ id: 'created' });
  });

  it('falls back to connectionSlug and connectionId route params when id and ctx.resourceId are absent', async () => {
    const slugRequest = buildRequest({
      method: 'POST',
      path: '/maintenance/retention/turboauto-prod/run',
      params: { connectionSlug: 'turboauto-prod' },
    });
    const connIdRequest = buildRequest({
      method: 'POST',
      path: '/backups/trigger/conn-uuid-1',
      params: { connectionId: 'conn-uuid-1' },
    });

    await firstValueFrom(interceptor.intercept(buildContext(slugRequest), nextHandler));
    await firstValueFrom(interceptor.intercept(buildContext(connIdRequest), nextHandler));

    expect(saved[0].resourceId).toBe('turboauto-prod');
    expect(saved[1].resourceId).toBe('conn-uuid-1');
  });
});
