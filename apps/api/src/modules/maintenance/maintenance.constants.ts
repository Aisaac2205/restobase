export const RETENTION_QUEUE_NAME = 'retention';
export const RETENTION_JOB_NAME = 'execute-retention-prune';
/** Runs the retention of every configured category of one connection. */
export const RETENTION_RUN_JOB_NAME = 'execute-connection-retention-run';

/** Deterministic id: at most one run job per connection. BullMQ ids cannot contain ':'. */
export const retentionRunJobId = (connectionSlug: string): string =>
  `retention-run-${connectionSlug}`;
