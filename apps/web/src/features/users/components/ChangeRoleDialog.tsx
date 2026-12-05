import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/shared/ui/dialog";
import type { UserRole } from "../types";

interface ChangeRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userName: string;
  nextRole: UserRole;
  isLoading: boolean;
  onConfirm: (currentPassword: string) => void;
}

export function ChangeRoleDialog({
  open,
  onOpenChange,
  userName,
  nextRole,
  isLoading,
  onConfirm,
}: ChangeRoleDialogProps) {
  const { t } = useTranslation("users");
  const [currentPassword, setCurrentPassword] = useState("");

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) setCurrentPassword("");
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("changeRole.title")}</DialogTitle>
          <DialogDescription>
            {t("changeRole.description", { name: userName, role: nextRole })}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm(currentPassword);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="cr-current-pass"
              className="text-sm font-medium text-foreground"
            >
              {t("stepUp.currentPassword")}
            </label>
            <Input
              id="cr-current-pass"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" type="button">
                {t("common.button.cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? t("common.button.saving") : t("common.button.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
