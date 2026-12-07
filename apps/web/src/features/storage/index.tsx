import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { HardDrive } from "lucide-react";
import { useCreateStorageConnection, useStorageConnections } from "./hooks/useStorage";
import StorageTable from "./components/StorageTable";
import StorageForm from "./components/StorageForm";
import { PageHeader } from "@/shared/ui/page-header";
import { Button } from "@/shared/ui/button";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { GlobalLoadingOverlay } from "@/shared/ui/TetrominoLoader";
import { apiErrorMessage } from "@/shared/lib/api-error";
import type { CreateStorageConnectionDto } from "./types";

export default function Storage() {
  const { t } = useTranslation("storage");
  const { data: connections = [], isLoading, error } = useStorageConnections();
  const createMutation = useCreateStorageConnection();

  const [showForm, setShowForm] = useState(false);
  const [formLoading, setFormLoading] = useState(false);

  const handleSubmit = useCallback(
    async (dto: CreateStorageConnectionDto) => {
      setFormLoading(true);
      try {
        await createMutation.mutateAsync(dto);
        toast.success(t("toast.created"));
        setShowForm(false);
      } catch {
        // Surfaced via mutation state.
      } finally {
        setFormLoading(false);
      }
    },
    [createMutation, t],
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
          action={<Button onClick={() => setShowForm(true)}>{t("action.new")}</Button>}
        />
      </div>
    );
  }

  const usedColors = connections.map((c) => c.color);

  return (
    <>
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title={t("page.title")}
          subtitle={t("page.subtitle")}
          actions={!showForm ? <Button onClick={() => setShowForm(true)}>{t("action.new")}</Button> : undefined}
        />

        {createMutation.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {apiErrorMessage(createMutation.error, t("error.unexpected", { ns: "common" }))}
            </AlertDescription>
          </Alert>
        )}

        {showForm && (
          <StorageForm
            onSubmit={handleSubmit}
            onCancel={() => setShowForm(false)}
            isLoading={formLoading}
            usedColors={usedColors}
          />
        )}

        <StorageTable connections={connections} isLoading={isLoading} />
      </div>
      <GlobalLoadingOverlay open={isLoading} label={t("loading")} />
    </>
  );
}
