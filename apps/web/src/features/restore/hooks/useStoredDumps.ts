import { useQuery } from "@tanstack/react-query";
import { dumpsApi } from "@/features/dumps/api/dumps-api";
import type { StoredDump } from "@/features/dumps/types";
import type { BackupCategory } from "@/types/backup.types";

interface UseStoredDumpsParams {
  connectionSlug: string | null;
  category: BackupCategory | null;
}

export function useStoredDumps({ connectionSlug, category }: UseStoredDumpsParams) {
  return useQuery<StoredDump[]>({
    queryKey: ["stored-dumps", connectionSlug, category],
    queryFn: async () => {
      if (!connectionSlug || !category) return [];
      const response = await dumpsApi.getStoredDumps({
        connectionSlug,
        category,
      });
      return Array.isArray(response) ? response : [];
    },
    enabled: !!connectionSlug && !!category,
    staleTime: 30_000,
  });
}
