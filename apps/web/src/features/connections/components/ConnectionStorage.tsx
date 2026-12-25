import { useTranslation } from "react-i18next";
import type { StorageConnection } from "@/features/storage/types";
import { isProdConnection, type Connection } from "../types";

interface ConnectionStorageProps {
  connection: Connection;
  storages: StorageConnection[];
}

/**
 * Where a connection's backups go: the storage's colour and name. Nothing for a
 * connection that is never backed up, or while its storage is not known.
 */
export function ConnectionStorage({ connection, storages }: ConnectionStorageProps) {
  const { t } = useTranslation("connections");
  if (!isProdConnection(connection)) return null;

  const { storageConnectionId } = connection;
  const storage = storages.find((s) =>
    storageConnectionId ? s.id === storageConnectionId : s.isDefault,
  );
  if (!storage) return null;

  const label = storageConnectionId ? storage.name : t("storage.usesDefault", { name: storage.name });
  return (
    <span
      data-connection-storage=""
      className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      title={`${t("column.storage")}: ${label}`}
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: storage.color }}
      />
      <span className="truncate">{label}</span>
    </span>
  );
}
