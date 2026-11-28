import { useTranslation } from "react-i18next";
import { Bell, Plus, X } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import type { NotificationFormState } from "../hooks/useNotificationSettings";
import { RuleToggleRow } from "./RuleToggleRow";

interface DeliveryRecipientsCardProps {
  form: NotificationFormState;
  recipientInput: string;
  onRecipientInputChange: (value: string) => void;
  onAddRecipient: () => void;
  onRemoveRecipient: (email: string) => void;
  onToggleEnabled: (checked: boolean) => void;
  onToggleNotifyAdmins: (checked: boolean) => void;
}

export function DeliveryRecipientsCard({
  form,
  recipientInput,
  onRecipientInputChange,
  onAddRecipient,
  onRemoveRecipient,
  onToggleEnabled,
  onToggleNotifyAdmins,
}: DeliveryRecipientsCardProps) {
  const { t } = useTranslation("settings");

  return (
    <Card variant="outlined" className="lg:col-span-5">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Bell className="size-4 text-muted-foreground" aria-hidden="true" />
            {t("notifications.deliveryTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("notifications.deliveryDescription")}
          </p>
        </div>

        <div className="divide-y divide-border">
          <RuleToggleRow
            id="notif-enabled"
            label={t("notifications.enabled")}
            description={t("notifications.enabledHint")}
            checked={form.enabled}
            onCheckedChange={onToggleEnabled}
          />
          <RuleToggleRow
            id="notif-admins"
            label={t("notifications.notifyAdmins")}
            description={t("notifications.notifyAdminsHint")}
            checked={form.notifyAdmins}
            disabled={!form.enabled}
            onCheckedChange={onToggleNotifyAdmins}
          />
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <label
            htmlFor="notif-recipient-input"
            className="text-xs font-medium text-text-primary"
          >
            {t("notifications.additionalRecipients")}
          </label>
          <div className="flex gap-2">
            <Input
              id="notif-recipient-input"
              type="email"
              value={recipientInput}
              onChange={(e) => onRecipientInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAddRecipient();
                }
              }}
              placeholder={t("notifications.recipientPlaceholder")}
              disabled={!form.enabled}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 shrink-0 cursor-pointer"
              onClick={onAddRecipient}
              disabled={!form.enabled || !recipientInput.trim()}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {t("notifications.addRecipient")}
            </Button>
          </div>

          {form.recipients.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {form.recipients.map((email) => (
                <Badge key={email} variant="secondary" className="gap-1 pr-1.5 font-normal">
                  <span>{email}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveRecipient(email)}
                    aria-label={`Remove ${email}`}
                    className="cursor-pointer rounded-full p-0.5 hover:bg-muted-foreground/20"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
