import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { authClient } from "@/shared/lib/auth-client";

export function usePasswordChange() {
  const { t } = useTranslation("settings");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const canSubmit =
    !isSaving &&
    currentPassword.length > 0 &&
    newPassword.length > 0 &&
    confirmPassword.length > 0;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    if (newPassword !== confirmPassword) {
      toast.error(t("security.mismatch"));
      return;
    }

    setIsSaving(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });
      if (result.error) {
        toast.error(result.error.message ?? t("security.passwordError"));
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success(t("security.passwordUpdated"));
    } catch {
      toast.error(t("security.passwordError"));
    } finally {
      setIsSaving(false);
    }
  };

  return {
    currentPassword,
    newPassword,
    confirmPassword,
    isSaving,
    canSubmit,
    setCurrentPassword,
    setNewPassword,
    setConfirmPassword,
    handleSubmit,
  };
}
