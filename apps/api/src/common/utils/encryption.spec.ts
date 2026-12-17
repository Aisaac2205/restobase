import { createCipheriv, randomBytes } from 'crypto';
import { buildConnectionAad, decrypt, encrypt } from './encryption';

const TEST_KEY = 'a'.repeat(64);

describe('encryption (SEC-10)', () => {
  const previousKey = process.env.ENCRYPTION_KEY;

  const rowA = {
    id: '00000000-0000-0000-0000-000000000001',
    environment: 'prod',
    dbType: 'postgres',
    host: 'prod.internal.',
    port: 5432,
    database: 'orders',
    username: 'svc_prod',
  };

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = TEST_KEY;
  });

  afterAll(() => {
    if (previousKey === undefined) {
      delete process.env.ENCRYPTION_KEY;
    } else {
      process.env.ENCRYPTION_KEY = previousKey;
    }
  });

  it('encrypts with v2 format (12-byte IV, 16-byte tag) and binds AAD to row context', () => {
    const aad = buildConnectionAad(rowA);
    const encoded = encrypt('super-secret', aad);
    const parts = encoded.split(':');

    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v2');
    expect(Buffer.from(parts[1], 'hex')).toHaveLength(12);
    expect(Buffer.from(parts[2], 'hex')).toHaveLength(16);
    expect(decrypt(encoded, aad)).toBe('super-secret');
  });

  it('normalizes trailing dot and casing in host when building AAD', () => {
    const aadA = buildConnectionAad(rowA);
    const aadB = buildConnectionAad({ ...rowA, host: '  PROD.INTERNAL  ' });

    expect(aadA).toBe(aadB);
  });

  it('rejects a ciphertext transplanted to another row or environment', () => {
    const encoded = encrypt('prod-secret', buildConnectionAad(rowA));
    const transplantedAad = buildConnectionAad({
      ...rowA,
      environment: 'qa',
      host: 'attacker.internal',
    });

    expect(() => decrypt(encoded, transplantedAad)).toThrow();
  });

  it('rejects truncated GCM authentication tags', () => {
    const aad = buildConnectionAad(rowA);
    const encoded = encrypt('secret', aad);
    const [version, iv, tag, ciphertext] = encoded.split(':');
    const truncated = `${version}:${iv}:${tag.slice(0, 16)}:${ciphertext}`;

    expect(() => decrypt(truncated, aad)).toThrow('Invalid encrypted payload length');
  });

  it('rejects unencrypted plaintext values instead of falling back', () => {
    expect(() => decrypt('plaintext-password')).toThrow('Invalid encrypted payload format');
  });

  it('keeps backward-compatible decryption for legacy v1 16-byte IV ciphertexts', () => {
    const key = Buffer.from(TEST_KEY, 'hex');
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    const encrypted = Buffer.concat([cipher.update('legacy-secret', 'utf-8'), cipher.final()]);
    const v1Encoded = `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`;

    expect(decrypt(v1Encoded, buildConnectionAad(rowA))).toBe('legacy-secret');
  });
});
