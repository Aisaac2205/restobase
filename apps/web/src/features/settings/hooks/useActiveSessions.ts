import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { authClient } from "@/shared/lib/auth-client";

export interface SessionItem {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt?: string | Date;
}

export function useActiveSessions(userId: string | undefined, sessionId: string | null) {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const [revokingToken, setRevokingToken] = useState<string | null>(null);

  const queryKey = ["auth", "sessions", userId, sessionId] as const;

  const query = useQuery({
    queryKey,
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async (): Promise<SessionItem[]> => {
      const result = await authClient.listSessions();
      if (result.error) {
        throw new Error(result.error.message ?? t("sessions.loadError"));
      }
      return Array.isArray(result.data) ? (result.data as SessionItem[]) : [];
    },
  });

  const revokeSession = async (token: string) => {
    setRevokingToken(token);
    try {
      const result = await authClient.revokeSession({ token });
      if (result.error) {
        toast.error(result.error.message ?? t("sessions.revokeError"));
        return;
      }
      queryClient.setQueryData<SessionItem[]>(queryKey, (prev) =>
        (prev ?? []).filter((item) => item.token !== token),
      );
      toast.success(t("sessions.revoked"));
    } catch {
      toast.error(t("sessions.revokeError"));
    } finally {
      setRevokingToken(null);
    }
  };

  return {
    sessions: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    revokingToken,
    revokeSession,
  };
}
