import { createHmac, hkdfSync, timingSafeEqual } from 'crypto';

/** What a download link grants: one dump of one storage connection, until it expires. */
export interface DownloadTokenClaims {
  storageConnectionId: string;
  key: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

/**
 * Domain-separates the signing key from the column encryption that also uses
 * `ENCRYPTION_KEY`: the HMAC never runs on the raw encryption key.
 */
const KEY_INFO = 'restobase:storage-download-token:v1';

function signingKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error('ENCRYPTION_KEY must be a 64-character hex string to sign download links.');
  }
  return Buffer.from(hkdfSync('sha256', Buffer.from(hex, 'hex'), Buffer.alloc(0), KEY_INFO, 32));
}

const mac = (payload: string) => createHmac('sha256', signingKey()).update(payload).digest();

/** `<base64url payload>.<base64url HMAC-SHA256>`; the payload is readable, not secret. */
export function signDownloadToken(claims: DownloadTokenClaims): string {
  const payload = Buffer.from(
    JSON.stringify({ s: claims.storageConnectionId, k: claims.key, e: claims.expiresAt }),
  ).toString('base64url');
  return `${payload}.${mac(payload).toString('base64url')}`;
}

/** The claims of a token that is authentic and not expired; null for anything else. */
export function verifyDownloadToken(token: string, now = Date.now()): DownloadTokenClaims | null {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;

  const expected = mac(payload);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let claims: { s?: unknown; k?: unknown; e?: unknown } | null;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!claims || typeof claims !== 'object') return null;
  const { s, k, e } = claims;
  if (typeof s !== 'string' || typeof k !== 'string' || typeof e !== 'number') return null;
  if (e <= now) return null;
  return { storageConnectionId: s, key: k, expiresAt: e };
}
