/// <reference types="jest" />
import { encryptedNullable } from './storage-connection.entity';

describe('encryptedNullable transformer', () => {
  const originalKey = process.env.ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
  });

  afterAll(() => {
    process.env.ENCRYPTION_KEY = originalKey;
  });

  it('round-trips a secret through encrypt on write and decrypt on read', () => {
    const stored = encryptedNullable.to('super-secret') as string;

    expect(stored).not.toBe('super-secret');
    expect(stored.split(':')).toHaveLength(4); // v2:iv:authTag:ciphertext
    expect(encryptedNullable.from(stored)).toBe('super-secret');
  });

  it('passes null/undefined through untouched (local connections have no secrets)', () => {
    expect(encryptedNullable.to(null)).toBeNull();
    expect(encryptedNullable.from(null)).toBeNull();
    expect(encryptedNullable.to(undefined as unknown as null)).toBeUndefined();
    expect(encryptedNullable.from(undefined as unknown as null)).toBeUndefined();
  });
});
