import { useTranslation } from "react-i18next";
import { Laptop, Loader2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { Badge, BadgeDot } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { useActiveSessions } from "../hooks/useActiveSessions";

interface ActiveSessionsCardProps {
  userId: string;
  sessionId: string | null;
}

export function ActiveSessionsCard({ userId, sessionId }: ActiveSessionsCardProps) {
  const { t } = useTranslation(["settings", "common"]);
  const { sessions, isLoading, isError, error, revokingToken, revokeSession } = useActiveSessions(
    userId,
    sessionId,
  );

  return (
    <Card variant="outlined" className="min-w-0 lg:col-span-12">
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Laptop className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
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
        ) : isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {error instanceof Error ? error.message : t("settings:sessions.loadError")}
            </AlertDescription>
          </Alert>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("settings:sessions.empty")}</p>
        ) : (
          <div className="divide-y divide-border">
            {sessions.map((session) => {
              const isCurrent = session.id === sessionId;
              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-medium text-text-primary sm:truncate">
                        {session.userAgent || t("settings:sessions.unknownDevice")}
                      </span>
                      {isCurrent && (
                        <Badge variant="outline" size="sm" className="shrink-0 text-text-secondary">
                          <BadgeDot tone="success" />
                          {t("settings:sessions.current")}
                        </Badge>
                      )}
                    </div>
                    {session.ipAddress && (
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground break-all">
                        {session.ipAddress}
                      </p>
                    )}
                  </div>

                  {!isCurrent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 self-start cursor-pointer sm:self-center"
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
