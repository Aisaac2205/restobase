import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { HardDrive } from "lucide-react";
import {
  useCreateStorageConnection,
  useDeleteStorageConnection,
  useStorageConnections,
  useTestRawStorageConnection,
  useTestStorageConnection,
  useUpdateStorageConnection,
} from "./hooks/useStorage";
import StorageTable from "./components/StorageTable";
import StorageForm from "./components/StorageForm";
import { StorageFilters, useStorageFilters } from "./components/StorageFilters";
import { ConfirmDefaultDeleteDialog } from "./components/ConfirmDefaultDeleteDialog";
import { PageHeader } from "@/shared/ui/page-header";
import { Button } from "@/shared/ui/button";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { GlobalLoadingOverlay } from "@/shared/ui/TetrominoLoader";
import { apiErrorMessage } from "@/shared/lib/api-error";
import type {
  CreateStorageConnectionDto,
  StorageConnection,
  StorageTestResult,
  UpdateStorageConnectionDto,
} from "./types";

/** A copy of `record` without `id`. */
function without<T>(record: Record<string, T>, id: string): Record<string, T> {
  const next = { ...record };
  delete next[id];
  return next;
}

export default function Storage() {
  const { t } = useTranslation("storage");
  const { data: connections = [], isLoading, error } = useStorageConnections();
  const createMutation = useCreateStorageConnection();
  const updateMutation = useUpdateStorageConnection();
  const deleteMutation = useDeleteStorageConnection();
  const testMutation = useTestStorageConnection();
  const testRawMutation = useTestRawStorageConnection();
  const { filters, setFilters, filtered } = useStorageFilters(connections);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StorageConnection | undefined>(undefined);
  const [formLoading, setFormLoading] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, StorageTestResult>>({});
  const [testLoading, setTestLoading] = useState<Record<string, boolean>>({});
  // A plain connection asks a yes/no; the default one asks for its exact name.
  const [deleteTarget, setDeleteTarget] = useState<StorageConnection | null>(null);
  const [defaultDeleteTarget, setDefaultDeleteTarget] = useState<StorageConnection | null>(null);
  const [defaultDeleteError, setDefaultDeleteError] = useState<string | null>(null);
  const [defaultDeleting, setDefaultDeleting] = useState(false);

  const openForm = (connection?: StorageConnection) => {
    setEditing(connection);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(undefined);
  };

  const handleSubmit = useCallback(
    async (dto: CreateStorageConnectionDto | UpdateStorageConnectionDto) => {
      setFormLoading(true);
      try {
        if (editing) {
          await updateMutation.mutateAsync({ id: editing.id, dto: dto as UpdateStorageConnectionDto });
          toast.success(t("toast.updated"));
          // The row's last probe tested the old config.
          setTestResults((prev) => without(prev, editing.id));
        } else {
          await createMutation.mutateAsync(dto as CreateStorageConnectionDto);
          toast.success(t("toast.created"));
        }
        setShowForm(false);
        setEditing(undefined);
      } catch {
        // Surfaced via mutation state.
      } finally {
        setFormLoading(false);
      }
    },
    [editing, createMutation, updateMutation, t],
  );

  const testRaw = useCallback(
    (dto: CreateStorageConnectionDto): Promise<StorageTestResult> => testRawMutation.mutateAsync(dto),
    [testRawMutation],
  );

  // Probes a saved connection; its result stays beside the row until the next probe.
  const handleTest = useCallback(
    async (id: string) => {
      setTestLoading((prev) => ({ ...prev, [id]: true }));
      setTestResults((prev) => without(prev, id));
      try {
        const result = await testMutation.mutateAsync(id);
        setTestResults((prev) => ({ ...prev, [id]: result }));
      } catch (err) {
        const message = apiErrorMessage(err, t("test.requestError"));
        setTestResults((prev) => ({ ...prev, [id]: { success: false, error: message } }));
      } finally {
        setTestLoading((prev) => ({ ...prev, [id]: false }));
      }
    },
    [testMutation, t],
  );

  const handleDeleted = useCallback(
    (id: string) => {
      toast.success(t("toast.deleted"));
      setTestResults((prev) => without(prev, id));
      setTestLoading((prev) => without(prev, id));
      // The form must not keep editing a connection that no longer exists.
      if (editing?.id === id) {
        setShowForm(false);
        setEditing(undefined);
      }
    },
    [editing, t],
  );

  const handleDelete = (connection: StorageConnection) => {
    if (connection.isDefault) {
      setDefaultDeleteError(null);
      setDefaultDeleteTarget(connection);
    } else {
      setDeleteTarget(connection);
    }
  };

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync({ id: deleteTarget.id });
      handleDeleted(deleteTarget.id);
    } catch {
      // Surfaced via mutation state.
    }
  }, [deleteTarget, deleteMutation, handleDeleted]);

  const handleDefaultDeleteOpenChange = useCallback(
    (open: boolean) => {
      if (open) return;
      setDefaultDeleteTarget(null);
      setDefaultDeleteError(null);
      // The refusal was shown in the dialog; it must not resurface on the page.
      deleteMutation.reset();
    },
    [deleteMutation],
  );

  const handleConfirmDefaultDelete = useCallback(
    async (confirmName: string) => {
      if (!defaultDeleteTarget) return;
      const { id } = defaultDeleteTarget;
      setDefaultDeleting(true);
      setDefaultDeleteError(null);
      try {
        await deleteMutation.mutateAsync({ id, confirmName });
        handleDeleted(id);
        setDefaultDeleteTarget(null);
      } catch (err) {
        // A mismatched name (403) or an expired session: the dialog stays open and says why.
        setDefaultDeleteError(apiErrorMessage(err, t("error.unexpected", { ns: "common" })));
      } finally {
        setDefaultDeleting(false);
      }
    },
    [defaultDeleteTarget, deleteMutation, handleDeleted, t],
  );

  if (error) {
    return (
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader title={t("page.title")} />
        <Alert variant="destructive">
          <AlertDescription>
            {t("error.load", {
              message: error instanceof Error ? error.message : t("error.generic", { ns: "common" }),
            })}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!isLoading && connections.length === 0 && !showForm) {
    return (
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader title={t("page.title")} subtitle={t("page.subtitle")} />
        <EmptyState
          icon={<HardDrive className="h-12 w-12" />}
          title={t("empty.title")}
          description={t("empty.description")}
          action={<Button onClick={() => openForm()}>{t("action.new")}</Button>}
        />
      </div>
    );
  }

  const usedColors = connections.map((c) => c.color);
  // While the default-delete dialog is open it shows its own refusal.
  const mutationError =
    createMutation.error ?? updateMutation.error ?? (defaultDeleteTarget ? null : deleteMutation.error);

  return (
    <>
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title={t("page.title")}
          subtitle={t("page.subtitle")}
          actions={!showForm ? <Button onClick={() => openForm()}>{t("action.new")}</Button> : undefined}
        />

        {mutationError && (
          <Alert variant="destructive">
            <AlertDescription>
              {apiErrorMessage(mutationError, t("error.unexpected", { ns: "common" }))}
            </AlertDescription>
          </Alert>
        )}

        {showForm && (
          <StorageForm
            // A fresh form per target, so switching rows never carries values over.
            key={editing?.id ?? "new"}
            connection={editing}
            onSubmit={handleSubmit}
            onCancel={closeForm}
            isLoading={formLoading}
            testRaw={testRaw}
            usedColors={usedColors}
          />
        )}

        <div className="space-y-4">
          <StorageFilters filters={filters} onChange={setFilters} />
          <StorageTable
            connections={filtered}
            isLoading={isLoading}
            onEdit={openForm}
            onDelete={handleDelete}
            onTest={(id) => void handleTest(id)}
            testResults={testResults}
            testLoading={testLoading}
          />
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t("confirm.deleteTitle")}
        description={t("confirm.delete", { name: deleteTarget?.name ?? "" })}
        confirmLabel={t("confirm.deleteAction")}
        cancelLabel={t("confirm.cancel")}
        destructive
        onConfirm={() => void handleConfirmDelete()}
      />

      <ConfirmDefaultDeleteDialog
        open={defaultDeleteTarget !== null}
        onOpenChange={handleDefaultDeleteOpenChange}
        connectionName={defaultDeleteTarget?.name ?? ""}
        isLoading={defaultDeleting}
        error={defaultDeleteError}
        onConfirm={(confirmName) => void handleConfirmDefaultDelete(confirmName)}
      />

      <GlobalLoadingOverlay open={isLoading} label={t("loading")} />
    </>
  );
}
