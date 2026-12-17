import {
  assertSafeCliConnection,
  buildSubprocessEnv,
} from './cli-subprocess';

describe('cli-subprocess', () => {
  describe('buildSubprocessEnv', () => {
    it('strips control-plane secrets and keeps allowlisted system and TLS variables', () => {
      const source: NodeJS.ProcessEnv = {
        PATH: '/usr/bin',
        HOME: '/home/node',
        TMPDIR: '/tmp',
        LANG: 'C.UTF-8',
        SSL_CERT_FILE: '/etc/ssl/certs/corp-ca.pem',
        SSL_CERT_DIR: '/etc/ssl/certs',
        ENCRYPTION_KEY: 'super-secret-key',
        DATABASE_URL: 'postgres://control/db',
        BETTER_AUTH_SECRET: 'auth-secret',
        R2_SECRET_ACCESS_KEY: 'r2-secret',
      };

      const env = buildSubprocessEnv({ MYSQL_PWD: 'db-pass' }, source);

      expect(env).toEqual({
        PATH: '/usr/bin',
        HOME: '/home/node',
        TMPDIR: '/tmp',
        LANG: 'C.UTF-8',
        SSL_CERT_FILE: '/etc/ssl/certs/corp-ca.pem',
        SSL_CERT_DIR: '/etc/ssl/certs',
        MYSQL_PWD: 'db-pass',
      });
    });
  });

  describe('assertSafeCliConnection', () => {
    const valid = {
      host: 'db-01.internal.local',
      username: 'app_user',
      database: 'my-app_prod.v2',
    };

    it('accepts legitimate hostnames, usernames and hyphenated database names', () => {
      expect(() => assertSafeCliConnection(valid)).not.toThrow();
    });

    it.each([
      ['leading dash in host', { ...valid, host: '--host=prod' }],
      ['leading dash in username', { ...valid, username: '-u' }],
      ['leading dash in database', { ...valid, database: '--local-infile=1' }],
      ['NUL byte in database', { ...valid, database: 'app\0prod' }],
      ['newline control char in host', { ...valid, host: 'db.local\n-h' }],
      ['libpq conninfo equals sign in database', { ...valid, database: 'hostaddr=10.0.0.1 dbname=prod' }],
      ['postgres:// URI in database', { ...valid, database: 'postgres://prod:5432/app' }],
      ['POSTGRESQL:// URI in database', { ...valid, database: 'POSTGRESQL://prod/app' }],
    ])('rejects %s', (_label, conn) => {
      expect(() => assertSafeCliConnection(conn)).toThrow();
    });
  });
});
