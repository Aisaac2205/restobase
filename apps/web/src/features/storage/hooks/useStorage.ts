import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiClient from "@/shared/lib/api-client";
import type {
  CreateStorageConnectionDto,
  StorageConnection,
  StorageTestResult,
  UpdateStorageConnectionDto,
} from "../types";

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

export function useUpdateStorageConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: string; dto: UpdateStorageConnectionDto }) => {
      const response = await apiClient.patch<StorageConnection>(`/storage/${id}`, dto);
      return response.data;
    },
    // Promoting a default demotes another row, so the whole list is refetched.
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY }),
  });
}

/** `confirmName` is required only for the default connection; the API checks it. */
export function useDeleteStorageConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, confirmName }: { id: string; confirmName?: string }) => {
      await apiClient.delete(`/storage/${id}`, confirmName ? { data: { confirmName } } : undefined);
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: STORAGE_QUERY_KEY }),
  });
}

/** Probes values that are not saved yet. Nothing changes, so nothing is invalidated. */
export function useTestRawStorageConnection() {
  return useMutation({
    mutationFn: async (dto: CreateStorageConnectionDto) => {
      const response = await apiClient.post<StorageTestResult>("/storage/test-raw", dto);
      return response.data;
    },
  });
}

/** Probes a saved connection with its stored (server-side) credentials. */
export function useTestStorageConnection() {
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.post<StorageTestResult>(`/storage/${id}/test`);
      return response.data;
    },
  });
}
