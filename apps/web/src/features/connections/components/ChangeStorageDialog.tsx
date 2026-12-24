import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import type { StorageConnection } from "@/features/storage/types";
import type { Connection } from "../types";
import { StorageSelect } from "./StorageSelect";

interface ChangeStorageDialogProps {
  /** The PROD connection being changed; null keeps the dialog closed. */
  connection: Connection | null;
  storages: StorageConnection[];
  isLoading: boolean;
  /** Why the last attempt was refused, as the API worded it. */
  error: string | null;
  onClose: () => void;
  onSave: (storageConnectionId: string | null) => void;
}

/** Chooses where the new backups of a PROD connection go. */
export function ChangeStorageDialog({ connection, onClose, ...form }: ChangeStorageDialogProps) {
  return (
    <Dialog open={connection !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {connection && (
          <ChangeStorageForm key={connection.id} connection={connection} onClose={onClose} {...form} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChangeStorageForm({
  connection,
  storages,
  isLoading,
  error,
  onClose,
  onSave,
}: ChangeStorageDialogProps & { connection: Connection }) {
  const { t } = useTranslation("connections");
  const [choice, setChoice] = useState(connection.storageConnectionId);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave(choice);
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("storage.dialog.title", { name: connection.name })}</DialogTitle>
        <DialogDescription>{t("storage.dialog.description")}</DialogDescription>
      </DialogHeader>

      <StorageSelect
        id="change-storage"
        storages={storages}
        value={choice}
        onChange={setChoice}
        disabled={isLoading}
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
          {t("form.button.cancel")}
        </Button>
        <Button type="submit" disabled={isLoading || choice === connection.storageConnectionId}>
          {isLoading ? t("form.button.saving") : t("form.button.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
