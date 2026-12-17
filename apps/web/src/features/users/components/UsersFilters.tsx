import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Filters } from "@/shared/ui/filters";
import type { UserRole } from "../types";

export interface UserFiltersState {
  search: string;
  role: "" | UserRole;
}

interface UsersFiltersProps {
  filters: UserFiltersState;
  onChange: (filters: UserFiltersState) => void;
}

function filtersToRecord(f: UserFiltersState): Record<string, string> {
  const r: Record<string, string> = {};
  if (f.search) r.search = f.search;
  if (f.role) r.role = f.role;
  return r;
}

function recordToFilters(r: Record<string, string>): UserFiltersState {
  return {
    search: r.search ?? "",
    role: (r.role ?? "") as "" | UserRole,
  };
}

export function UsersFilters({ filters, onChange }: UsersFiltersProps) {
  const { t } = useTranslation("users");

  const roleOptions = useMemo(
    () => [
      { value: "", label: t("filter.allRoles") },
      { value: "admin", label: t("filter.admins") },
      { value: "user", label: t("filter.users") },
    ],
    [t],
  );

  const handleFiltersChange = useCallback(
    (next: Record<string, string>) => {
      onChange(recordToFilters(next));
    },
    [onChange],
  );

  return (
    <Filters.Root
      filters={filtersToRecord(filters)}
      onFiltersChange={handleFiltersChange}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Filters.Trigger />
        <Filters.ActiveChips className="flex-1" />
      </div>
      <Filters.Popover>
        <Filters.Search
          filterKey="search"
          label={t("filter.search")}
          placeholder={t("filter.searchPlaceholder")}
        />
        <Filters.Select
          filterKey="role"
          label={t("filter.role")}
          options={roleOptions}
          placeholder={t("filter.allRoles")}
        />
      </Filters.Popover>
    </Filters.Root>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located filter hook; splitting into its own file only for Fast Refresh is out of scope here
export function useUserFilters() {
  const [filters, setFilters] = useState<UserFiltersState>({
    search: "",
    role: "",
  });
  return { filters, setFilters };
}
