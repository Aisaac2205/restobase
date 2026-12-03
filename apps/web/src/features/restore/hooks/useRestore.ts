import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { restoreApi } from "../api/restore-api";
import type {
  RestoreState,
  DryRunResult,
  RestoreJob,
  RestoreDto,
} from "../types";

const JOB_POLL_MS = 1000;

type JobStatus = RestoreJob["status"];

function isTerminal(status: JobStatus | undefined): status is "completed" | "failed" {
  return status === "completed" || status === "failed";
}

interface UseRestoreReturn {
  state: RestoreState;
  dryRunResult: DryRunResult | null;
  restoreJob: RestoreJob | null;
  finalStatus: JobStatus | null;
  isLoading: boolean;
  error: string | null;
  executeDryRun: (dto: RestoreDto) => Promise<void>;
  confirmRestore: (dto: RestoreDto) => Promise<void>;
  setDone: (finalStatus: JobStatus) => void;
  reset: () => void;
}

export function useRestore(): UseRestoreReturn {
  const { t } = useTranslation("restore");
  const queryClient = useQueryClient();
  const [rawState, setRawState] = useState<RestoreState>("idle");
  const [dryRunResult, setDryRunResult] = useState<DryRunResult | null>(null);
  const [restoreJob, setRestoreJob] = useState<RestoreJob | null>(null);
  const [manualFinalStatus, setManualFinalStatus] = useState<JobStatus | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const announcedRef = useRef(new Set<string>());

  // The job status endpoint is the source of truth. The query polls only until
  // the job is terminal and stops by itself on unmount or when the job id goes
  // away (reset), so no timer is owned by this hook.
  const jobId = rawState === "running" ? (restoreJob?.id ?? null) : null;
  const { data: job } = useQuery({
    queryKey: ["restore", "job", jobId],
    queryFn: () => restoreApi.getRestore(jobId!),
    enabled: jobId !== null,
    retry: false,
    refetchInterval: (query) =>
      isTerminal(query.state.data?.status) ? false : JOB_POLL_MS,
  });
  const terminalJob = job && isTerminal(job.status) ? job : null;

  useEffect(() => {
    if (!terminalJob || announcedRef.current.has(terminalJob.id)) return;
    announcedRef.current.add(terminalJob.id);
    void queryClient.invalidateQueries({ queryKey: ["restore", "history"] });
    if (terminalJob.status === "completed") {
      toast.success(t("toast.restoreCompleted"));
    } else {
      toast.error(t("toast.restoreFailed"), {
        description: terminalJob.errorMessage ?? t("toast.unknownError"),
      });
    }
  }, [terminalJob, queryClient, t]);

  const state: RestoreState =
    rawState === "running" && terminalJob ? "done" : rawState;
  const finalStatus = manualFinalStatus ?? terminalJob?.status ?? null;
  const error =
    requestError ??
    (terminalJob?.status === "failed"
      ? (terminalJob.errorMessage ?? t("toast.unknownError"))
      : null);

  function reset() {
    setRawState("idle");
    setDryRunResult(null);
    setRestoreJob(null);
    setManualFinalStatus(null);
    setIsLoading(false);
    setRequestError(null);
  }

  async function executeDryRun(dto: RestoreDto) {
    setIsLoading(true);
    setRequestError(null);

    try {
      const result = await restoreApi.executeDryRun(dto);

      if (result.dryRunResult) {
        setDryRunResult(result.dryRunResult);
      }

      setRawState("dry-run");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("toast.dryRunError");
      setRequestError(message);
    } finally {
      setIsLoading(false);
    }
  }

  async function confirmRestore(dto: RestoreDto) {
    setIsLoading(true);
    setRequestError(null);

    try {
      const result = await restoreApi.executeRestore(dto);

      setRestoreJob({
        id: result.jobId,
        status: "running",
        createdAt: new Date().toISOString(),
      });
      setRawState("running");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("toast.restoreError");
      setRequestError(message);
    } finally {
      setIsLoading(false);
    }
  }

  function setDone(status: JobStatus) {
    setManualFinalStatus(status);
    setRawState("done");
  }

  return {
    state,
    dryRunResult,
    restoreJob,
    finalStatus,
    isLoading,
    error,
    executeDryRun,
    confirmRestore,
    setDone,
    reset,
  };
}
