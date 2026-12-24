import { useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound, Eye, EyeOff } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from "@/shared/ui/dialog";
import { useChangePassword } from "../hooks/useUsers";

interface ChangePasswordDialogProps {
  userId: string;
  userName: string;
  disabled?: boolean;
  disabledTitle?: string;
  /** Controlled open state, for a second way in such as the phone row menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ChangePasswordDialog({
  userId,
  userName,
  disabled = false,
  disabledTitle,
  open: openProp,
  onOpenChange,
}: ChangePasswordDialogProps) {
  const { t } = useTranslation("users");
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = openProp ?? uncontrolledOpen;
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const mutation = useChangePassword();

  function setOpen(next: boolean) {
    if (openProp === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setPassword("");
      setCurrentPassword("");
      setShowPassword(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled}
          title={disabled && disabledTitle ? disabledTitle : t("changePassword.title")}
          aria-label={t("changePassword.ariaLabel", { name: userName })}
        >
          <KeyRound className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("changePassword.title")}</DialogTitle>
          <DialogDescription>{userName}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate(
              { userId, newPassword: password, currentPassword },
              {
                onSuccess: () => {
                  setOpen(false);
                  setPassword("");
                  setCurrentPassword("");
                  setShowPassword(false);
                },
              },
            );
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="cp-pass"
              className="text-sm font-medium text-foreground"
            >
              {t("changePassword.field.newPassword")}
            </label>
            <div className="relative">
              <Input
                id="cp-pass"
                type={showPassword ? "text" : "password"}
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="pr-10"
                aria-describedby="cp-pass-hint"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword ? t("changePassword.hide") : t("changePassword.show")
                }
                aria-pressed={showPassword}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <p id="cp-pass-hint" className="text-xs text-muted-foreground">
              {t("changePassword.hint.policy")}
            </p>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cp-current-pass"
              className="text-sm font-medium text-foreground"
            >
              {t("stepUp.currentPassword")}
            </label>
            <Input
              id="cp-current-pass"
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
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t("common.button.saving") : t("common.button.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
