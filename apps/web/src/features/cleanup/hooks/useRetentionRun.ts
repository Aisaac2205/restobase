import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { APP_CONFIG } from "@/config";
import { connectionRetentionApi } from "../api/connection-retention-api";
import type { RetentionRunStatus } from "../types";

export const RETENTION_QUERY_KEY = ["connection-retention"] as const;

/** URL search param that keeps the followed run across reloads. */
export const RUN_JOB_PARAM = "job";

/** Status polling used only while the event stream is unavailable. */
const FALLBACK_POLL_MS = 2000;

export interface RunProgress {
  processed: number;
  total: number;
  percent: number;
}

type RunStreamEvent =
  | { type: "progress"; payload: { percent: number; processed?: number; total?: number } }
  | { type: "log"; payload: unknown }
  | { type: "completed"; payload: unknown }
  | { type: "failed"; payload: unknown };

export const isTerminalRun = (status: RetentionRunStatus | undefined) =>
  status?.state === "completed" || status?.state === "failed";

export function retentionRunStreamUrl(connectionSlug: string, jobId: string): string {
  return `${APP_CONFIG.apiBaseUrl}/maintenance/retention/${encodeURIComponent(
    connectionSlug,
  )}/run/${encodeURIComponent(jobId)}/stream`;
}

function isStreamEvent(value: unknown): value is RunStreamEvent {
  return (
    !!value &&
    typeof value === "object" &&
    "type" in value &&
    typeof value.type === "string"
  );
}

/** Frames arrive bare or wrapped as `{ data: event }` by the API's interceptor. */
function parseEvent(raw: unknown): RunStreamEvent | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isStreamEvent(parsed)) return parsed;
    if (parsed && typeof parsed === "object" && "data" in parsed && isStreamEvent(parsed.data)) {
      return parsed.data;
    }
  } catch {
    // Ignored: the status endpoint settles the outcome anyway.
  }
  return null;
}

/**
 * Starts the retention run (the server answers at once with a job id) and
 * follows it. The job id lives in the URL, so a reload picks the run up again:
 * `GET status` is the source of truth, and the SSE stream only adds live
 * progress while the job is waiting or active. Caches are refreshed when the
 * request settles (success or error) and again when the job ends, because the
 * server may have deleted before the client lost the response.
 */
export function useRetentionRun(
  connectionSlug: string,
  onFinished: (status: RetentionRunStatus) => void,
) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const jobId = searchParams.get(RUN_JOB_PARAM);

  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [streamFailed, setStreamFailed] = useState(false);

  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });
  const startedHereRef = useRef<string | null>(null);
  const sawLiveRef = useRef(new Set<string>());
  const finishedRef = useRef(new Set<string>());

  const setJob = useCallback(
    (id: string | null) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (id) next.set(RUN_JOB_PARAM, id);
          else next.delete(RUN_JOB_PARAM);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const refreshCaches = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: [...RETENTION_QUERY_KEY, connectionSlug, "preview"],
    });
    void queryClient.invalidateQueries({ queryKey: ["storage-overview"] });
    void queryClient.invalidateQueries({ queryKey: ["dumps"] });
    void queryClient.invalidateQueries({ queryKey: ["r2-dumps"] });
  }, [queryClient, connectionSlug]);

  const statusKey = [...RETENTION_QUERY_KEY, connectionSlug, "run", jobId] as const;

  const start = useMutation<{ jobId: string }, Error>({
    mutationFn: () => connectionRetentionApi.startRun(connectionSlug),
    onSuccess: (data) => {
      // The job id is deterministic per connection: forget any earlier status.
      queryClient.removeQueries({
        queryKey: [...RETENTION_QUERY_KEY, connectionSlug, "run"],
      });
      finishedRef.current.delete(data.jobId);
      sawLiveRef.current.delete(data.jobId);
      startedHereRef.current = data.jobId;
      setProgress(null);
      setStreamFailed(false);
      setJob(data.jobId);
    },
    onSettled: refreshCaches,
  });

  const statusQuery = useQuery<RetentionRunStatus>({
    queryKey: statusKey,
    queryFn: () => connectionRetentionApi.getRunStatus(connectionSlug, jobId!),
    enabled: jobId !== null,
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
    refetchInterval: (query) =>
      streamFailed && !isTerminalRun(query.state.data) ? FALLBACK_POLL_MS : false,
  });
  const status = statusQuery.data;
  const live = status?.state === "waiting" || status?.state === "active";

  // An unknown or expired job id (for example a stale link): drop it.
  useEffect(() => {
    if (jobId && statusQuery.isError) setJob(null);
  }, [jobId, statusQuery.isError, setJob]);

  // Live progress while the job runs.
  useEffect(() => {
    if (!jobId || !live || streamFailed) return;
    const source = new EventSource(retentionRunStreamUrl(connectionSlug, jobId), {
      withCredentials: true,
    });
    const refetchStatus = () =>
      queryClient.invalidateQueries({
        queryKey: [...RETENTION_QUERY_KEY, connectionSlug, "run", jobId],
      });

    source.onmessage = (message: MessageEvent) => {
      const event = parseEvent(message.data);
      if (!event) return;
      if (event.type === "progress") {
        const { percent, processed = 0, total = 0 } = event.payload;
        setProgress({ percent, processed, total });
      } else if (event.type === "completed" || event.type === "failed") {
        source.close();
        void refetchStatus();
      }
    };
    // Closed explicitly: a native EventSource would reconnect and replay in a loop.
    source.onerror = () => {
      source.close();
      setStreamFailed(true);
    };
    return () => source.close();
  }, [jobId, live, streamFailed, connectionSlug, queryClient]);

  useEffect(() => {
    if (!jobId || !status) return;
    if (!isTerminalRun(status)) {
      sawLiveRef.current.add(jobId);
      return;
    }
    if (finishedRef.current.has(jobId)) return;
    finishedRef.current.add(jobId);
    refreshCaches();
    // A run opened from a reload that was already finished is shown, not announced again.
    if (startedHereRef.current === jobId || sawLiveRef.current.has(jobId)) {
      onFinishedRef.current(status);
    }
  }, [status, jobId, refreshCaches]);

  return {
    run: () => start.mutateAsync(),
    isRunning: start.isPending || live || (jobId !== null && statusQuery.isPending),
    progress,
    /** Outcome of the followed run once it ended; stays until dismissed. */
    lastRun: isTerminalRun(status) ? status! : null,
    dismissRun: () => setJob(null),
  };
}
