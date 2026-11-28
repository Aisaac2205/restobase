import { JsonRecord, redactSensitive } from '../../common/sanitization/redact-sensitive';

export type AuditOutcome = 'success' | 'failure';

export type AuditSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface AuthAuditActor {
  id: string;
  email: string;
}

export interface AuthAuditInput {
  path: string;
  failed: boolean;
  body: JsonRecord;
  ipAddress: string | null;
  userAgent: string | null;
  user: AuthAuditActor | null;
}

export interface AuthAuditEvent {
  action: string;
  outcome: AuditOutcome;
  severity: AuditSeverity;
  userId: string;
  username: string;
  ipAddress: string | null;
  userAgent: string | null;
  resourceType: string;
  resourceId: string;
  metadata: JsonRecord;
}

const ANONYMOUS = 'anonymous';

const SEVERITY_RANK: Readonly<Record<AuditSeverity, number>> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

function maxSeverity(a: AuditSeverity, b: AuditSeverity): AuditSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

// Baseline weight of each security-relevant auth mutation when it succeeds.
// High-frequency read endpoints (/get-session, /list-sessions, /admin/list-users)
// stay unlisted so SPA polling never floods the append-only audit_logs table.
const BASE_SEVERITY: Readonly<Record<string, AuditSeverity>> = {
  '/sign-in/email': 'low',
  '/sign-out': 'low',
  '/sign-up/email': 'medium',
  '/request-password-reset': 'medium',
  '/reset-password': 'high',
  '/change-password': 'high',
  '/change-email': 'high',
  '/update-user': 'low',
  '/delete-user': 'high',
  '/revoke-session': 'medium',
  '/revoke-sessions': 'medium',
  '/revoke-other-sessions': 'medium',
  '/admin/create-user': 'high',
  '/admin/set-role': 'critical',
  '/admin/remove-user': 'high',
  '/admin/update-user': 'medium',
  '/admin/set-user-password': 'high',
  '/admin/ban-user': 'high',
  '/admin/unban-user': 'high',
  '/admin/impersonate-user': 'critical',
  '/admin/stop-impersonating': 'medium',
  '/admin/revoke-user-session': 'medium',
  '/admin/revoke-user-sessions': 'medium',
};

// Entry flows where the caller has no existing session yet; every other audited
// path acts on an active session whose actor must be captured in hooks.before
// (for example, /sign-out deletes the session row before hooks.after runs).
const SESSIONLESS_ENTRY_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/email',
  '/sign-up/email',
  '/request-password-reset',
  '/reset-password',
]);

export function isAuditedAuthPath(path: string): boolean {
  return Object.prototype.hasOwnProperty.call(BASE_SEVERITY, path);
}

export function isSessionBoundAuditPath(path: string): boolean {
  return isAuditedAuthPath(path) && !SESSIONLESS_ENTRY_PATHS.has(path);
}

function extractAuthMetadata(path: string, body: JsonRecord): JsonRecord {
  const metadata: JsonRecord = {};

  if (path.startsWith('/admin/')) {
    if (typeof body.userId === 'string' && body.userId) {
      metadata.targetUserId = body.userId;
    }
    if (typeof body.email === 'string' && body.email) {
      metadata.targetEmail = body.email;
    }
    if (typeof body.name === 'string' && body.name) {
      metadata.targetName = body.name;
    }
    if (
      typeof body.role === 'string' ||
      (Array.isArray(body.role) && body.role.length > 0)
    ) {
      metadata.role = body.role;
    }
    if (typeof body.banReason === 'string' && body.banReason) {
      metadata.banReason = body.banReason;
    }
    if (
      typeof body.data === 'object' &&
      body.data !== null &&
      !Array.isArray(body.data)
    ) {
      metadata.data = redactSensitive(body.data as JsonRecord);
    }
    return metadata;
  }

  if (path === '/change-email' && typeof body.newEmail === 'string' && body.newEmail) {
    metadata.newEmail = body.newEmail;
  }
  if (path === '/update-user' && typeof body.name === 'string' && body.name) {
    metadata.name = body.name;
  }
  if (
    path === '/change-password' &&
    typeof body.revokeOtherSessions === 'boolean'
  ) {
    metadata.revokeOtherSessions = body.revokeOtherSessions;
  }

  return metadata;
}

export function toAuthAuditEvent(input: AuthAuditInput): AuthAuditEvent | null {
  if (!isAuditedAuthPath(input.path)) {
    return null;
  }

  const baseSeverity = BASE_SEVERITY[input.path];
  const resourceId = input.path.replace(/^\//, '');
  const attempted =
    typeof input.body.email === 'string' ? input.body.email : ANONYMOUS;

  return {
    action: `auth.${resourceId.replace(/\//g, '.')}`,
    outcome: input.failed ? 'failure' : 'success',
    severity: input.failed ? maxSeverity('medium', baseSeverity) : baseSeverity,
    userId: input.user?.id ?? ANONYMOUS,
    username: input.user?.email ?? attempted,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    resourceType: 'Auth',
    resourceId,
    metadata: extractAuthMetadata(input.path, input.body),
  };
}
