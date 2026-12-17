import { useCallback } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { BackupHistorySummary, DumpsFilters } from "../types";
import { dumpsApi } from "../api/dumps-api";

interface UseDumpsSummaryReturn {
  data: BackupHistorySummary | undefined;
  isLoading: boolean;
  isPlaceholderData: boolean;
  error: Error | null;
}

export function useDumpsSummary(filters: DumpsFilters): UseDumpsSummaryReturn {
  const queryKey = ["dumps", "summary", filters] as const;

  const queryFn = useCallback((): Promise<BackupHistorySummary> => {
    const hasFilters = Boolean(
      filters.connectionId ||
        filters.environment ||
        filters.status ||
        filters.from ||
        filters.to,
    );
    return dumpsApi.getHistorySummary(hasFilters ? filters : undefined);
  }, [filters]);

  const query = useQuery<BackupHistorySummary, Error>({
    queryKey,
    queryFn,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    error: query.error,
  };
}
