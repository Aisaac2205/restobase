import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { HardDrive } from "lucide-react";
import {
  useCreateStorageConnection,
  useStorageConnections,
  useTestRawStorageConnection,
  useTestStorageConnection,
} from "./hooks/useStorage";
import StorageTable from "./components/StorageTable";
import StorageForm from "./components/StorageForm";
import { PageHeader } from "@/shared/ui/page-header";
import { Button } from "@/shared/ui/button";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { GlobalLoadingOverlay } from "@/shared/ui/TetrominoLoader";
import { apiErrorMessage } from "@/shared/lib/api-error";
import type { CreateStorageConnectionDto, StorageTestResult } from "./types";

export default function Storage() {
  const { t } = useTranslation("storage");
  const { data: connections = [], isLoading, error } = useStorageConnections();
  const createMutation = useCreateStorageConnection();
  const testMutation = useTestStorageConnection();
  const testRawMutation = useTestRawStorageConnection();

  const [showForm, setShowForm] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, StorageTestResult>>({});
  const [testLoading, setTestLoading] = useState<Record<string, boolean>>({});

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

  const testRaw = useCallback(
    (dto: CreateStorageConnectionDto): Promise<StorageTestResult> => testRawMutation.mutateAsync(dto),
    [testRawMutation],
  );

  // Probes a saved connection; its result stays beside the row until the next probe.
  const handleTest = useCallback(
    async (id: string) => {
      setTestLoading((prev) => ({ ...prev, [id]: true }));
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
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
            testRaw={testRaw}
            usedColors={usedColors}
          />
        )}

        <StorageTable
          connections={connections}
          isLoading={isLoading}
          onTest={(id) => void handleTest(id)}
          testResults={testResults}
          testLoading={testLoading}
        />
      </div>
      <GlobalLoadingOverlay open={isLoading} label={t("loading")} />
    </>
  );
}
