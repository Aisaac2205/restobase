import { signDownloadToken, verifyDownloadToken } from './download-token';

describe('download tokens', () => {
  const originalKey = process.env.ENCRYPTION_KEY;
  const claims = { storageConnectionId: 'st-1', key: 'shop/backup/x.dump', expiresAt: 2_000 };

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
  });
  afterAll(() => {
    process.env.ENCRYPTION_KEY = originalKey;
  });

  it('round-trips the claims while the token is valid', () => {
    expect(verifyDownloadToken(signDownloadToken(claims), 1_000)).toEqual(claims);
  });

  it('refuses an expired token', () => {
    expect(verifyDownloadToken(signDownloadToken(claims), 2_000)).toBeNull();
  });

  it('refuses a token whose claims were changed', () => {
    const [, signature] = signDownloadToken(claims).split('.');
    const forged = Buffer.from(
      JSON.stringify({ s: 'st-1', k: 'other/secret.dump', e: 2_000 }),
    ).toString('base64url');
    expect(verifyDownloadToken(`${forged}.${signature}`, 1_000)).toBeNull();
  });

  it('refuses a token signed with another ENCRYPTION_KEY', () => {
    const token = signDownloadToken(claims);
    process.env.ENCRYPTION_KEY = 'b'.repeat(64);
    expect(verifyDownloadToken(token, 1_000)).toBeNull();
  });

  it.each(['', 'abc', 'a.b.c', '.sig', 'payload.'])('refuses the malformed token %j', (token) => {
    expect(verifyDownloadToken(token, 1_000)).toBeNull();
  });
});
