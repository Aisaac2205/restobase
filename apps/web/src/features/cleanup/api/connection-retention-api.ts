import apiClient from "@/shared/lib/api-client";
import type {
  ConnectionRetentionPolicy,
  ConnectionRetentionPolicyInput,
  RetentionPreviewItem,
  RetentionRunStatus,
} from "../types";

export const connectionRetentionApi = {
  /** When the automatic retention sweep runs next (ISO, UTC). */
  getSchedule: () =>
    apiClient
      .get<{ nextRunAt: string }>("/maintenance/retention/schedule")
      .then((r) => r.data),

  getPolicies: (connectionSlug: string) =>
    apiClient
      .get<ConnectionRetentionPolicy[]>(
        `/maintenance/retention/${connectionSlug}`,
      )
      .then((r) => r.data),

  updatePolicies: (
    connectionSlug: string,
    policies: ConnectionRetentionPolicyInput[],
  ) =>
    apiClient
      .put<ConnectionRetentionPolicy[]>(
        `/maintenance/retention/${connectionSlug}`,
        { policies },
      )
      .then((r) => r.data),

  /** Dry run of the given (possibly unsaved) policies. */
  getPreview: (
    connectionSlug: string,
    policies: ConnectionRetentionPolicyInput[],
  ) =>
    apiClient
      .post<RetentionPreviewItem[]>(
        `/maintenance/retention/${connectionSlug}/preview`,
        { policies },
      )
      .then((r) => r.data),

  /** Enqueues the run (202); the result is read from `getRunStatus`. */
  startRun: (connectionSlug: string) =>
    apiClient
      .post<{ jobId: string }>(`/maintenance/retention/${connectionSlug}/run`)
      .then((r) => r.data),

  getRunStatus: (connectionSlug: string, jobId: string) =>
    apiClient
      .get<RetentionRunStatus>(
        `/maintenance/retention/${connectionSlug}/run/${jobId}`,
      )
      .then((r) => r.data),
};
