import { useTranslation } from "react-i18next";
import { Laptop, Loader2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Badge, BadgeDot } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { useActiveSessions } from "../hooks/useActiveSessions";

interface ActiveSessionsCardProps {
  userId: string;
  sessionId: string | null;
}

export function ActiveSessionsCard({ userId, sessionId }: ActiveSessionsCardProps) {
  const { t } = useTranslation(["settings", "common"]);
  const { sessions, isLoading, revokingToken, revokeSession } = useActiveSessions(
    userId,
    sessionId,
  );

  return (
    <Card variant="outlined" className="lg:col-span-12">
      <CardContent className="space-y-4 p-5 sm:p-6">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Laptop className="size-4 text-muted-foreground" aria-hidden="true" />
            {t("settings:sessions.title")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("settings:sessions.description")}
          </p>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>{t("common:route.loading")}</span>
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("settings:sessions.empty")}</p>
        ) : (
          <div className="divide-y divide-border">
            {sessions.map((session) => {
              const isCurrent = session.id === sessionId;
              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-text-primary">
                        {session.userAgent || t("settings:sessions.unknownDevice")}
                      </span>
                      {isCurrent && (
                        <Badge variant="outline" size="sm" className="text-text-secondary">
                          <BadgeDot tone="success" />
                          {t("settings:sessions.current")}
                        </Badge>
                      )}
                    </div>
                    {session.ipAddress && (
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {session.ipAddress}
                      </p>
                    )}
                  </div>

                  {!isCurrent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="cursor-pointer"
                      disabled={revokingToken === session.token}
                      onClick={() => void revokeSession(session.token)}
                    >
                      {t("settings:sessions.revoke")}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
