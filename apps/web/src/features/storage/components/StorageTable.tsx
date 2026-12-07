import { useTranslation } from "react-i18next";
import { ClipboardList } from "lucide-react";
import { ClampText, DataTable, type Column } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { Badge } from "@/shared/ui/badge";
import { STORAGE_TYPE_META } from "../lib/storage-types";
import type { StorageConnection } from "../types";

interface StorageTableProps {
  connections: StorageConnection[];
  isLoading: boolean;
}

/** A small round swatch of the connection's colour. Inline style: the colour is arbitrary hex. */
function ColorSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span
      className="inline-block size-3 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
      style={{ backgroundColor: color }}
      role="img"
      aria-label={label}
      title={label}
    />
  );
}

export default function StorageTable({ connections, isLoading }: StorageTableProps) {
  const { t } = useTranslation("storage");

  const destinationOf = (c: StorageConnection): string => {
    if (c.storageType === "local") {
      return t("destination.paths", { count: c.localPaths?.length ?? 0 });
    }
    return c.bucket ?? t("destination.none");
  };

  const columns: Column<StorageConnection>[] = [
    {
      header: t("column.name"),
      accessor: (c) => (
        <div className="flex min-w-0 items-center gap-2">
          <ColorSwatch color={c.color} label={t("swatch.aria", { name: c.name })} />
          <ClampText text={c.name} className="min-w-0 @max-2xl/table:[overflow-wrap:anywhere]" />
          {c.isDefault ? (
            <Badge variant="outline" size="sm">
              {t("badge.default")}
            </Badge>
          ) : null}
        </div>
      ),
      className: "font-medium",
      stack: "title",
    },
    {
      header: t("column.type"),
      accessor: (c) => {
        const Icon = STORAGE_TYPE_META[c.storageType].icon;
        return (
          <span className="inline-flex items-center gap-1.5 text-sm">
            <Icon className="size-4 text-muted-foreground" />
            {t(STORAGE_TYPE_META[c.storageType].labelKey)}
          </span>
        );
      },
      width: "w-40",
      stack: "field",
    },
    {
      header: t("column.destination"),
      accessor: (c) => (
        <span className="truncate text-sm text-muted-foreground" title={destinationOf(c)}>
          {destinationOf(c)}
        </span>
      ),
      width: "w-48 @4xl/table:w-64",
      stack: "field",
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={connections}
      getRowId={(item) => item.id}
      loading={isLoading}
      caption={t("page.title")}
      narrowLayout="stack"
      layout="fixed"
      emptyMessage={t("empty.filtered.title")}
      emptyContent={
        <EmptyState
          icon={<ClipboardList className="size-6 text-muted-foreground/60" />}
          title={t("empty.filtered.title")}
          description={t("empty.filtered.description")}
          className="py-6"
        />
      }
    />
  );
}
