import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link2, Loader2, Trash2, Upload, User } from "lucide-react";
import type { AuthUser } from "@/shared/hooks/useAuth";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Badge, BadgeDot } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { useProfileForm } from "../hooks/useProfileForm";

const PRIMARY_BUTTON_CLASS =
  "bg-text-primary text-background hover:bg-text-primary/90 cursor-pointer";

interface ProfileDetailsCardProps {
  user: AuthUser;
}

export function ProfileDetailsCard({ user }: ProfileDetailsCardProps) {
  const { t } = useTranslation(["settings", "common"]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
    name,
    image,
    avatarMode,
    isSaving,
    canSubmit,
    setName,
    setImageUrl,
    selectAvatarMode,
    handleFileSelected,
    handleRemoveImage,
    handleSubmit,
  } = useProfileForm(user);

  const initials = (name || user.email).slice(0, 2).toUpperCase();
  const roleLabel = t(`common:role.${user.role}`, { defaultValue: user.role });
  const hasImage = image.trim().length > 0;
  const isUploadedDataUrl = image.trim().startsWith("data:");

  return (
    <Card variant="outlined" className="lg:col-span-7">
      <CardContent className="space-y-6 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <User className="size-4 text-muted-foreground" aria-hidden="true" />
              {t("settings:profile.title")}
            </h3>
            <p className="text-xs text-muted-foreground">
              {t("settings:profile.description")}
            </p>
          </div>
          <Badge variant="secondary" className="shrink-0">
            {roleLabel}
          </Badge>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {hasImage ? (
                <img
                  src={image.trim()}
                  alt={name || user.email}
                  className="size-14 shrink-0 rounded-full object-cover ring-1 ring-border"
                />
              ) : (
                <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#bfe70a] text-base font-bold text-black ring-1 ring-black/10 select-none">
                  {initials}
                </div>
              )}

              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-text-primary">
                    {t("settings:profile.avatar")}
                  </span>
                  {isUploadedDataUrl && (
                    <Badge variant="outline" size="sm" className="text-text-secondary">
                      <BadgeDot tone="success" />
                      {t("settings:profile.uploadedBadge")}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("settings:profile.avatarHint")}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(event) => {
                      handleFileSelected(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant={avatarMode === "upload" ? "secondary" : "outline"}
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => {
                      selectAvatarMode("upload");
                      fileInputRef.current?.click();
                    }}
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    {t("settings:profile.uploadPhoto")}
                  </Button>
                  <Button
                    type="button"
                    variant={avatarMode === "url" ? "secondary" : "outline"}
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => selectAvatarMode("url")}
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    {t("settings:profile.useUrl")}
                  </Button>
                  {hasImage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer text-muted-foreground hover:text-destructive"
                      onClick={handleRemoveImage}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      {t("settings:profile.removePhoto")}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {avatarMode === "url" && (
              <div className="space-y-1.5 border-t border-border/70 pt-3">
                <label
                  htmlFor="profile-avatar-url"
                  className="text-xs font-medium text-text-primary"
                >
                  {t("settings:profile.avatar")} URL
                </label>
                <Input
                  id="profile-avatar-url"
                  type="url"
                  value={isUploadedDataUrl ? "" : image}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder={t("settings:profile.avatarUrlPlaceholder")}
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-name"
                className="text-xs font-medium text-text-primary"
              >
                {t("settings:profile.name")}
              </label>
              <Input
                id="profile-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("settings:profile.namePlaceholder")}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-email"
                className="text-xs font-medium text-text-primary"
              >
                {t("settings:profile.email")}
              </label>
              <Input id="profile-email" value={user.email} disabled />
            </div>
          </div>

          <div className="flex justify-end border-t border-border pt-4">
            <Button
              type="submit"
              size="sm"
              className={PRIMARY_BUTTON_CLASS}
              disabled={!canSubmit}
            >
              {isSaving && <Loader2 className="size-3.5 animate-spin" />}
              {isSaving ? t("common:action.saving") : t("common:action.save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
