import { useTranslation } from "react-i18next";
import { ClipboardList } from "lucide-react";
import { ClampText, DataTable, RowActionsMenu, type Column, type RowAction } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import TestStorageBadge from "./TestStorageBadge";
import { STORAGE_TYPE_META } from "../lib/storage-types";
import type { StorageConnection, StorageTestResult } from "../types";

interface StorageTableProps {
  connections: StorageConnection[];
  isLoading: boolean;
  onEdit: (connection: StorageConnection) => void;
  onDelete: (connection: StorageConnection) => void;
  onTest: (id: string) => void;
  testResults: Record<string, StorageTestResult>;
  testLoading: Record<string, boolean>;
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

export default function StorageTable({
  connections,
  isLoading,
  onEdit,
  onDelete,
  onTest,
  testResults,
  testLoading,
}: StorageTableProps) {
  const { t } = useTranslation("storage");

  /** Every action of a row, in menu order. */
  const actionsOf = (c: StorageConnection): RowAction[] => {
    const isTesting = testLoading[c.id] ?? false;
    return [
      { label: isTesting ? t("action.testing") : t("action.test"), onSelect: () => onTest(c.id), disabled: isTesting },
      { label: t("action.edit"), onSelect: () => onEdit(c) },
      { label: t("action.delete"), onSelect: () => onDelete(c), destructive: true },
    ];
  };

  const resultOf = (c: StorageConnection) => {
    const isTesting = testLoading[c.id] ?? false;
    const testResult = testResults[c.id] ?? null;
    return isTesting || testResult ? { isTesting, testResult } : null;
  };

  const destinationOf = (c: StorageConnection): string => {
    if (c.storageType === "local") {
      return t("destination.paths", { count: c.localPaths?.length ?? 0 });
    }
    return c.bucket ?? t("destination.none");
  };

  const columns: Column<StorageConnection>[] = [
    {
      header: t("column.name"),
      accessor: (c) => {
        const result = resultOf(c);
        return (
          // In a card the wrapper steps aside; the result moves to the card's footer.
          <div className="flex min-w-0 flex-col gap-0.5 @max-2xl/table:contents">
            <div className="flex min-w-0 items-center gap-2">
              <ColorSwatch color={c.color} label={t("swatch.aria", { name: c.name })} />
              <ClampText text={c.name} className="min-w-0 @max-2xl/table:[overflow-wrap:anywhere]" />
              {c.isDefault ? (
                <Badge variant="outline" size="sm">
                  {t("badge.default")}
                </Badge>
              ) : null}
            </div>
            {result ? (
              <span className="flex min-w-0 font-normal @max-2xl/table:hidden">
                <TestStorageBadge result={result.testResult} isLoading={result.isTesting} truncate />
              </span>
            ) : null}
          </div>
        );
      },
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
        <ClampText
          text={destinationOf(c)}
          className="text-sm text-muted-foreground @max-2xl/table:[overflow-wrap:anywhere]"
        />
      ),
      width: "w-48 @4xl/table:w-64",
      stack: "field",
    },
    {
      // A menu-only column is too narrow for its name, which stays for screen readers.
      header: <span className="@max-4xl/table:sr-only">{t("column.actions")}</span>,
      accessor: (c) => {
        const result = resultOf(c);
        const isTesting = testLoading[c.id] ?? false;
        return (
          <div className="flex items-center gap-2 whitespace-nowrap @max-2xl/table:w-full @max-2xl/table:whitespace-normal">
            <Button
              variant="outline"
              size="sm"
              className="hidden @4xl/table:inline-flex"
              onClick={() => onTest(c.id)}
              disabled={isTesting}
            >
              {isTesting ? t("action.testing") : t("action.test")}
            </Button>
            <RowActionsMenu label={t("action.actionsAria", { name: c.name })} actions={actionsOf(c)} />
            {/* Card: the result sits in the footer; the table shows it under the name. */}
            {result ? (
              <span className="contents @2xl/table:hidden">
                <TestStorageBadge result={result.testResult} isLoading={result.isTesting} />
              </span>
            ) : null}
          </div>
        );
      },
      width: "w-14 @4xl/table:w-48",
      stack: "footer",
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
