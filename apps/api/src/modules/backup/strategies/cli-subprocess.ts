const ALLOWED_SUBPROCESS_ENV_KEYS = [
  'PATH',
  'HOME',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LC_ALL',
  'TZ',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
] as const;

const PG_URI_PREFIX = /^postgres(?:ql)?:\/\//i;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function isSafeCliArgument(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    !value.startsWith('-') &&
    !hasControlChar(value)
  );
}

export function isSafeHost(value: unknown): value is string {
  return (
    isSafeCliArgument(value) &&
    !value.includes('/') &&
    !value.includes('\\')
  );
}

export function isSafeDatabaseName(value: unknown): value is string {
  return (
    isSafeCliArgument(value) &&
    !value.includes('=') &&
    !PG_URI_PREFIX.test(value)
  );
}

export function assertSafeCliConnection(connection: {
  host: string;
  username: string;
  database: string;
}): void {
  if (!isSafeHost(connection.host)) {
    throw new Error('Invalid connection host for CLI execution');
  }
  if (!isSafeCliArgument(connection.username)) {
    throw new Error('Invalid connection username for CLI execution');
  }
  if (!isSafeDatabaseName(connection.database)) {
    throw new Error('Invalid connection database name for CLI execution');
  }
}

export function buildSubprocessEnv(
  extra: Record<string, string | undefined>,
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ALLOWED_SUBPROCESS_ENV_KEYS) {
    const value = source[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }
  return env;
}
