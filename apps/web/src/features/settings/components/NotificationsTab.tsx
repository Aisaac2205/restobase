import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/shared/hooks/useAuth";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import {
  useNotificationSettings,
  useNotificationSettingsForm,
} from "../hooks/useNotificationSettings";
import { ProviderStatusCard } from "./ProviderStatusCard";
import { DeliveryRecipientsCard } from "./DeliveryRecipientsCard";
import { AlertRulesCard } from "./AlertRulesCard";

export function NotificationsTab() {
  const { t } = useTranslation(["settings", "common"]);
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useNotificationSettings(true);
  const {
    form,
    canSave,
    isSaving,
    recipientInput,
    setRecipientInput,
    updateForm,
    addRecipient,
    removeRecipient,
    save,
  } = useNotificationSettingsForm(data?.settings);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <span>{t("common:route.loading")}</span>
      </div>
    );
  }

  if (isError || !data || !form) {
    return (
      <Card variant="outlined">
        <CardContent className="flex items-center justify-between p-5 sm:p-6">
          <p className="text-sm text-destructive">{t("settings:notifications.loadError")}</p>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => void refetch()}
          >
            {t("common:action.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <ProviderStatusCard
        status={data.status}
        defaultRecipient={user?.email ?? ""}
      />
      <DeliveryRecipientsCard
        form={form}
        recipientInput={recipientInput}
        onRecipientInputChange={setRecipientInput}
        onAddRecipient={addRecipient}
        onRemoveRecipient={removeRecipient}
        onToggleEnabled={(checked) => updateForm((prev) => ({ ...prev, enabled: checked }))}
        onToggleNotifyAdmins={(checked) =>
          updateForm((prev) => ({ ...prev, notifyAdmins: checked }))
        }
      />
      <AlertRulesCard
        form={form}
        canSave={canSave}
        isSaving={isSaving}
        onToggleRule={(field, checked) =>
          updateForm((prev) => ({ ...prev, [field]: checked }))
        }
        onSave={save}
      />
    </div>
  );
}
