import { useTranslation } from "react-i18next";
import type { StorageConnection } from "@/features/storage/types";

interface StorageSelectProps {
  id: string;
  storages: StorageConnection[];
  /** The chosen storage connection; null means "the default one, whichever it is". */
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}

/** Chooses where the backups of a connection go. */
export function StorageSelect({ id, storages, value, onChange, disabled }: StorageSelectProps) {
  const { t } = useTranslation("connections");
  const defaultStorage = storages.find((s) => s.isDefault);
  const chosen = value ? storages.find((s) => s.id === value) : defaultStorage;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-muted-foreground">
        {t("storage.label")}
      </label>
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="size-3 shrink-0 rounded-full border border-border"
          style={{ backgroundColor: chosen?.color }}
        />
        <select
          id={id}
          className="w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={disabled}
        >
          <option value="">
            {defaultStorage
              ? t("storage.default", { name: defaultStorage.name })
              : t("storage.defaultUnset")}
          </option>
          {storages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
