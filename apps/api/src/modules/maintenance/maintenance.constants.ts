export const RETENTION_QUEUE_NAME = 'retention';
export const RETENTION_JOB_NAME = 'execute-retention-prune';
/** Runs the retention of every configured category of one connection. */
export const RETENTION_RUN_JOB_NAME = 'execute-connection-retention-run';

/** Deterministic id: at most one run job per connection. BullMQ ids cannot contain ':'. */
export const retentionRunJobId = (connectionSlug: string): string =>
  `retention-run-${connectionSlug}`;

/**
 * SSE stream id of one run. The BullMQ job id is reused by every run of a
 * connection, so the job timestamp keeps a new run from replaying the history
 * of the previous one.
 */
export const retentionRunSseId = (jobId: string, jobTimestamp: number): string =>
  `${jobId}-${jobTimestamp}`;

/** Most deletable dumps a retention preview lists per category (the counts stay exact). */
export const RETENTION_PREVIEW_CANDIDATE_LIMIT = 50;
