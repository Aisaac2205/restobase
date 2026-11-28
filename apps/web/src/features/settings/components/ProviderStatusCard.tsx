import { useTranslation } from "react-i18next";
import { Loader2, Mail, Send } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Badge, BadgeDot } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import type { NotificationProviderStatus } from "../types";
import { useTestEmailForm } from "../hooks/useNotificationSettings";

interface ProviderStatusCardProps {
  status: NotificationProviderStatus;
  defaultRecipient: string;
}

export function ProviderStatusCard({
  status,
  defaultRecipient,
}: ProviderStatusCardProps) {
  const { t } = useTranslation("settings");
  const { recipient, setRecipient, isSending, sendTest } =
    useTestEmailForm(defaultRecipient);

  return (
    <Card variant="outlined" className="lg:col-span-12">
      <CardContent className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                {t("notifications.providerTitle")}
              </h3>
              <Badge variant="outline" size="sm" className="text-text-secondary">
                <BadgeDot tone={status.configured ? "success" : "warning"} />
                {status.configured
                  ? t("notifications.status.configured")
                  : t("notifications.status.unconfigured")}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("notifications.providerDescription")}
            </p>
          </div>

          <form
            onSubmit={(e) => void sendTest(e)}
            className="flex flex-col gap-2 sm:flex-row sm:items-center lg:min-w-[360px]"
          >
            <Input
              type="email"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={t("notifications.testPlaceholder")}
              disabled={!status.configured || isSending}
              aria-label={t("notifications.testTitle")}
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={!status.configured || isSending}
              className="h-9 shrink-0 cursor-pointer"
            >
              {isSending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Send className="size-3.5" aria-hidden="true" />
              )}
              {isSending
                ? t("notifications.testSending")
                : t("notifications.testAction")}
            </Button>
          </form>
        </div>

        {!status.configured && (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {t("notifications.unconfiguredHint")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
