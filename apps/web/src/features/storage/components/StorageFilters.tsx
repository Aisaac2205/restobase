import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Filters, type FilterOption } from "@/shared/ui/filters";
import { STORAGE_TYPE_META } from "../lib/storage-types";
import type { StorageConnection, StorageType } from "../types";

export interface StorageFiltersState {
  search: string;
  storageType: string;
}

interface StorageFiltersProps {
  filters: StorageFiltersState;
  onChange: (filters: StorageFiltersState) => void;
}

const STORAGE_TYPES: StorageType[] = ["r2", "s3", "local"];

export function StorageFilters({ filters, onChange }: StorageFiltersProps) {
  const { t } = useTranslation("storage");

  const typeOptions: FilterOption[] = STORAGE_TYPES.map((type) => ({
    value: type,
    label: t(STORAGE_TYPE_META[type].labelKey),
  }));

  // Filters works on a flat record that omits empty keys.
  const record: Record<string, string> = {};
  if (filters.search) record.search = filters.search;
  if (filters.storageType) record.storageType = filters.storageType;

  return (
    <Filters.Root
      filters={record}
      onFiltersChange={(r) => onChange({ search: r.search ?? "", storageType: r.storageType ?? "" })}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full sm:min-w-[220px] sm:w-auto sm:flex-1">
          <Filters.Search filterKey="search" placeholder={t("filter.searchPlaceholder")} />
        </div>
        <Filters.Trigger />
        <Filters.ActiveChips className="flex-1" />
      </div>
      <Filters.Popover>
        <Filters.Select
          filterKey="storageType"
          label={t("filter.type")}
          options={typeOptions}
          placeholder={t("filter.allTypes")}
        />
      </Filters.Popover>
    </Filters.Root>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located filter hook, same as ConnectionFilters
export function useStorageFilters(connections: StorageConnection[]) {
  const [filters, setFilters] = useState<StorageFiltersState>({ search: "", storageType: "" });

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return connections.filter(
      (c) =>
        (!q || c.name.toLowerCase().includes(q) || (c.bucket ?? "").toLowerCase().includes(q)) &&
        (!filters.storageType || c.storageType === filters.storageType),
    );
  }, [connections, filters]);

  return { filters, setFilters, filtered };
}
