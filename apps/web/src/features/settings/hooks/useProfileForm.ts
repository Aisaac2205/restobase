import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { authClient } from "@/shared/lib/auth-client";
import type { AuthUser } from "@/shared/hooks/useAuth";

export const MAX_AVATAR_BYTES = 256 * 1024;

export type AvatarSourceMode = "upload" | "url";

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function useProfileForm(user: AuthUser | null) {
  const { t } = useTranslation("settings");
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftImage, setDraftImage] = useState<string | null>(null);
  const [draftMode, setDraftMode] = useState<AvatarSourceMode | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const initialName = (user?.name ?? "").trim();
  const initialImage = (user?.image ?? "").trim();

  const name = draftName ?? user?.name ?? "";
  const image = draftImage ?? user?.image ?? "";
  const defaultMode: AvatarSourceMode =
    initialImage && !initialImage.startsWith("data:") ? "url" : "upload";
  const avatarMode: AvatarSourceMode = draftMode ?? defaultMode;

  const trimmedName = name.trim();
  const trimmedImage = image.trim();
  const isDirty = trimmedName !== initialName || trimmedImage !== initialImage;
  const canSubmit = isDirty && trimmedName.length > 0 && !isSaving;

  const selectAvatarMode = (mode: AvatarSourceMode) => {
    setDraftMode(mode);
    // Keep uploaded files and external URLs mutually exclusive so state stays unambiguous.
    if (mode === "url" && trimmedImage.startsWith("data:")) {
      setDraftImage("");
    } else if (mode === "upload" && trimmedImage && !trimmedImage.startsWith("data:")) {
      setDraftImage("");
    }
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error(t("profile.avatarTooLarge"));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraftMode("upload");
        setDraftImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setDraftImage("");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    if (avatarMode === "url" && trimmedImage.length > 0 && !isHttpUrl(trimmedImage)) {
      toast.error(t("profile.invalidAvatarUrl"));
      return;
    }

    setIsSaving(true);
    try {
      const result = await authClient.updateUser({
        name: trimmedName,
        image: trimmedImage.length > 0 ? trimmedImage : null,
      });
      if (result.error) {
        toast.error(result.error.message ?? t("profile.saveError"));
        return;
      }
      setDraftName(null);
      setDraftImage(null);
      setDraftMode(null);
      toast.success(t("profile.saved"));
    } catch {
      toast.error(t("profile.saveError"));
    } finally {
      setIsSaving(false);
    }
  };

  return {
    name,
    image,
    avatarMode,
    isDirty,
    isSaving,
    canSubmit,
    setName: setDraftName,
    setImageUrl: setDraftImage,
    selectAvatarMode,
    handleFileSelected,
    handleRemoveImage,
    handleSubmit,
  };
}
