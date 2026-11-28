import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import type { NotificationFormState } from "../hooks/useNotificationSettings";
import { RuleToggleRow } from "./RuleToggleRow";

const PRIMARY_BUTTON_CLASS =
  "bg-text-primary text-background hover:bg-text-primary/90 cursor-pointer";

type RuleField =
  | "onBackupFailed"
  | "onRestoreFailed"
  | "onRestoreCompleted"
  | "onRetentionFailed"
  | "onHighSeverityAudit";

interface AlertRulesCardProps {
  form: NotificationFormState;
  canSave: boolean;
  isSaving: boolean;
  onToggleRule: (field: RuleField, checked: boolean) => void;
  onSave: () => Promise<void>;
}

export function AlertRulesCard({
  form,
  canSave,
  isSaving,
  onToggleRule,
  onSave,
}: AlertRulesCardProps) {
  const { t } = useTranslation(["settings", "common"]);

  return (
    <Card variant="outlined" className="lg:col-span-7">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-text-primary">
            {t("settings:notifications.rulesTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("settings:notifications.rulesDescription")}
          </p>
        </div>

        <div className="divide-y divide-border">
          <RuleToggleRow
            id="rule-backup-failed"
            label={t("settings:notifications.rule.backupFailed")}
            description={t("settings:notifications.rule.backupFailedHint")}
            checked={form.onBackupFailed}
            disabled={!form.enabled}
            onCheckedChange={(checked) => onToggleRule("onBackupFailed", checked)}
          />
          <RuleToggleRow
            id="rule-restore-failed"
            label={t("settings:notifications.rule.restoreFailed")}
            description={t("settings:notifications.rule.restoreFailedHint")}
            checked={form.onRestoreFailed}
            disabled={!form.enabled}
            onCheckedChange={(checked) => onToggleRule("onRestoreFailed", checked)}
          />
          <RuleToggleRow
            id="rule-restore-completed"
            label={t("settings:notifications.rule.restoreCompleted")}
            description={t("settings:notifications.rule.restoreCompletedHint")}
            checked={form.onRestoreCompleted}
            disabled={!form.enabled}
            onCheckedChange={(checked) => onToggleRule("onRestoreCompleted", checked)}
          />
          <RuleToggleRow
            id="rule-retention-failed"
            label={t("settings:notifications.rule.retentionFailed")}
            description={t("settings:notifications.rule.retentionFailedHint")}
            checked={form.onRetentionFailed}
            disabled={!form.enabled}
            onCheckedChange={(checked) => onToggleRule("onRetentionFailed", checked)}
          />
          <RuleToggleRow
            id="rule-high-severity-audit"
            label={t("settings:notifications.rule.highSeverityAudit")}
            description={t("settings:notifications.rule.highSeverityAuditHint")}
            checked={form.onHighSeverityAudit}
            disabled={!form.enabled}
            onCheckedChange={(checked) => onToggleRule("onHighSeverityAudit", checked)}
          />
        </div>

        <div className="flex justify-end border-t border-border pt-4">
          <Button
            type="button"
            size="sm"
            className={PRIMARY_BUTTON_CLASS}
            onClick={() => void onSave()}
            disabled={!canSave}
          >
            {isSaving && <Loader2 className="size-3.5 animate-spin" />}
            {isSaving ? t("common:action.saving") : t("common:action.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
