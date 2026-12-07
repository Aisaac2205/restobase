import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Alert, AlertDescription } from "@/shared/ui/alert";

interface ConfirmDefaultDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Name of the default connection; it must be typed back exactly. */
  connectionName: string;
  isLoading: boolean;
  /** Why the last attempt was refused, as the API worded it. */
  error: string | null;
  onConfirm: (confirmName: string) => void;
}

/**
 * Deleting the default connection leaves new backups with no target, so the
 * admin types its exact name, which the API checks again before deleting.
 */
export function ConfirmDefaultDeleteDialog({
  open,
  onOpenChange,
  connectionName,
  isLoading,
  error,
  onConfirm,
}: ConfirmDefaultDeleteDialogProps) {
  const { t } = useTranslation("storage");
  const [typedName, setTypedName] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the typed name when the dialog closes, keyed on the `open` prop
    if (!open) setTypedName("");
  }, [open]);

  // The API compares the name exactly, so neither case nor spaces are forgiven.
  const canConfirm = typedName === connectionName && !isLoading;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (canConfirm) onConfirm(typedName);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              {t("deleteDefault.title")}
            </DialogTitle>
            <DialogDescription>{t("deleteDefault.description")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <label htmlFor="confirm-default-delete-name" className="text-sm text-muted-foreground">
              {t("deleteDefault.nameLabel", { name: connectionName })}
            </label>
            <Input
              id="confirm-default-delete-name"
              autoComplete="off"
              autoFocus
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              disabled={isLoading}
              placeholder={connectionName}
            />
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
              {t("confirm.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={!canConfirm}>
              {isLoading ? t("deleteDefault.deleting") : t("confirm.deleteAction")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
