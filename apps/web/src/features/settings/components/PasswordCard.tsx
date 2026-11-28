import { useTranslation } from "react-i18next";
import { Loader2, Shield } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Card, CardContent } from "@/shared/ui/card";
import { usePasswordChange } from "../hooks/usePasswordChange";

const PRIMARY_BUTTON_CLASS =
  "bg-text-primary text-background hover:bg-text-primary/90 cursor-pointer";

export function PasswordCard() {
  const { t } = useTranslation("settings");
  const {
    currentPassword,
    newPassword,
    confirmPassword,
    isSaving,
    canSubmit,
    setCurrentPassword,
    setNewPassword,
    setConfirmPassword,
    handleSubmit,
  } = usePasswordChange();

  return (
    <Card variant="outlined" className="min-w-0 lg:col-span-5">
      <CardContent className="space-y-6 p-4 sm:p-6">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Shield className="size-4 text-muted-foreground" aria-hidden="true" />
            {t("security.title")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("security.description")}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="current-password"
              className="text-xs font-medium text-text-primary"
            >
              {t("security.currentPassword")}
            </label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-password" className="text-xs font-medium text-text-primary">
              {t("security.newPassword")}
            </label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="confirm-password"
              className="text-xs font-medium text-text-primary"
            >
              {t("security.confirmPassword")}
            </label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end border-t border-border pt-4">
            <Button
              type="submit"
              size="sm"
              className={`w-full sm:w-auto ${PRIMARY_BUTTON_CLASS}`}
              disabled={!canSubmit}
            >
              {isSaving && <Loader2 className="size-3.5 animate-spin" />}
              {isSaving ? t("security.updating") : t("security.updatePassword")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
