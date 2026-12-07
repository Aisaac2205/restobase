import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/shared/lib/api-client";
import type { CreateStorageConnectionDto, StorageConnection } from "../types";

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

export function useCreateStorageConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateStorageConnectionDto) => {
      const response = await apiClient.post<StorageConnection>("/storage", dto);
      return response.data;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY }),
  });
}
