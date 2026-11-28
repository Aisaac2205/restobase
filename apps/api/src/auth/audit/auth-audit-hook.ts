import { JsonRecord } from '../../common/sanitization/redact-sensitive';
import {
  isSessionBoundAuditPath,
  toAuthAuditEvent,
  type AuthAuditActor,
} from './auth-audit-event';
import {
  writeAuthAuditEvent,
  type AuditInsertExecutor,
} from './auth-audit-writer';

export interface AuthHookUser {
  id?: string;
  email?: string;
}

interface AuthHookSession {
  user?: AuthHookUser | null;
}

/**
 * The subset of Better Auth's middleware context this hook actually reads.
 * Declared structurally so the hook stays testable without constructing a
 * real auth instance, and so a Better Auth type change surfaces here rather
 * than deep inside the audit logic.
 */
export interface AuthHookContext {
  path: string;
  body?: JsonRecord;
  headers?: Headers;
  context: {
    returned?: unknown;
    newSession?: AuthHookSession | null;
    session?: AuthHookSession | null;
  };
}

// Keyed on `ctx.context` (created per request by Better Auth) so an actor
// resolved in `hooks.before` survives even when the endpoint deletes the
// session row (/sign-out) or rejects the caller before setting `session` (403).
const capturedActors = new WeakMap<object, AuthAuditActor>();

// nginx overwrites both X-Real-IP and X-Forwarded-For with a single
// validated client address (see apps/web/templates/default.conf.template),
// and AuthController populates x-real-ip from Express's req.ip when running
// locally without nginx.
const CLIENT_IP_HEADER = 'x-real-ip';
const FORWARDED_FOR_HEADER = 'x-forwarded-for';

function toActor(user?: AuthHookUser | null): AuthAuditActor | null {
  return user?.id && user.email ? { id: user.id, email: user.email } : null;
}

function resolveClientIp(headers?: Headers): string | null {
  const realIp = headers?.get(CLIENT_IP_HEADER)?.trim();
  if (realIp) return realIp;

  const forwarded = headers?.get(FORWARDED_FOR_HEADER)?.split(',')[0]?.trim();
  return forwarded || null;
}

/**
 * Captures the signed-in caller BEFORE endpoints like `/sign-out` delete the
 * session from PostgreSQL or `/admin/*` rejects an unauthorized caller.
 * Never throws: an audit lookup error must never block authentication.
 */
export function createAuthAuditBeforeHook<
  TCtx extends { path: string; context: object },
>(
  resolveSessionUser: (ctx: TCtx) => Promise<AuthHookUser | null | undefined>,
): (ctx: TCtx) => Promise<void> {
  return async (ctx: TCtx): Promise<void> => {
    if (!isSessionBoundAuditPath(ctx.path)) {
      return;
    }

    try {
      const actor = toActor(await resolveSessionUser(ctx));
      if (actor) {
        capturedActors.set(ctx.context, actor);
      }
    } catch {
      // Best-effort pre-capture; hooks.after falls back to ANONYMOUS cleanly.
    }
  };
}

export function createAuthAuditHook(
  exec: AuditInsertExecutor,
): (ctx: AuthHookContext) => Promise<void> {
  return async (ctx: AuthHookContext): Promise<void> => {
    const actor =
      capturedActors.get(ctx.context) ??
      toActor(ctx.context.newSession?.user) ??
      toActor(ctx.context.session?.user);

    const event = toAuthAuditEvent({
      path: ctx.path,
      // Better Auth surfaces a rejected endpoint as an APIError placed on
      // ctx.context.returned rather than by throwing past the after hook.
      failed: ctx.context.returned instanceof Error,
      body: ctx.body ?? {},
      ipAddress: resolveClientIp(ctx.headers),
      userAgent: ctx.headers?.get('user-agent') ?? null,
      user: actor,
    });

    if (!event) {
      return;
    }

    await writeAuthAuditEvent(exec, event);
  };
}
