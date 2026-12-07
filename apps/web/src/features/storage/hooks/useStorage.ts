import { useQuery } from "@tanstack/react-query";
import apiClient from "@/shared/lib/api-client";
import type { StorageConnection } from "../types";

export const STORAGE_QUERY_KEY = ["storage"] as const;

export function useStorageConnections() {
  return useQuery({
    queryKey: STORAGE_QUERY_KEY,
    queryFn: async () => {
      const response = await apiClient.get<StorageConnection[]>("/storage");
      return Array.isArray(response.data) ? response.data : [];
    },
    refetchInterval: 30_000,
  });
}
