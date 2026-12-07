import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const AUTH_TAG_LENGTH = 16;
const V1_IV_LENGTH = 16;
const V2_IV_LENGTH = 12;
const V2_PREFIX = 'v2';
const HEX_PATTERN = /^[0-9a-f]+$/i;

export interface ConnectionAadContext {
  id: string;
  environment: string;
  dbType: string;
  host: string;
  port: number;
  database: string;
  username: string;
}

export function buildConnectionAad(ctx: ConnectionAadContext): string {
  const normalizedHost = ctx.host.trim().replace(/\.+$/, '').toLowerCase();
  return JSON.stringify([
    ctx.id,
    ctx.environment,
    ctx.dbType,
    normalizedHost,
    ctx.port,
    ctx.database,
    ctx.username,
  ]);
}

function getKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length !== 64 || !HEX_PATTERN.test(key)) {
    throw new Error(
      'ENCRYPTION_KEY must be a 64-character hex string (32 bytes). ' +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
    );
  }
  return Buffer.from(key, 'hex');
}

function decodeHex(value: string, expectedBytes?: number): Buffer {
  if (value.length % 2 !== 0 || (value.length > 0 && !HEX_PATTERN.test(value))) {
    throw new Error('Invalid encrypted payload encoding');
  }
  const buf = Buffer.from(value, 'hex');
  if (expectedBytes !== undefined && buf.length !== expectedBytes) {
    throw new Error('Invalid encrypted payload length');
  }
  return buf;
}

export function encrypt(plaintext: string, aad?: string): string {
  const key = getKey();
  const iv = randomBytes(V2_IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  if (aad !== undefined) {
    cipher.setAAD(Buffer.from(aad, 'utf-8'));
  }

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf-8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Format: v2:iv:authTag:ciphertext (all hex-encoded, 12-byte IV, 16-byte tag)
  return `${V2_PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(encoded: string, aad?: string): string {
  const key = getKey();
  const parts = encoded.split(':');

  if (parts.length === 4 && parts[0] === V2_PREFIX) {
    const iv = decodeHex(parts[1], V2_IV_LENGTH);
    const authTag = decodeHex(parts[2], AUTH_TAG_LENGTH);
    const encrypted = decodeHex(parts[3]);

    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    if (aad !== undefined) {
      decipher.setAAD(Buffer.from(aad, 'utf-8'));
    }
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  }

  // Backward-compatible read for legacy v1 ciphertexts (16-byte IV, no AAD).
  if (parts.length === 3) {
    const iv = decodeHex(parts[0], V1_IV_LENGTH);
    const authTag = decodeHex(parts[1], AUTH_TAG_LENGTH);
    const encrypted = decodeHex(parts[2]);

    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  }

  throw new Error('Invalid encrypted payload format');
}
