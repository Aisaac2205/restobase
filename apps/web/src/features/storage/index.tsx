import { useTranslation } from "react-i18next";
import { HardDrive } from "lucide-react";
import { useStorageConnections } from "./hooks/useStorage";
import StorageTable from "./components/StorageTable";
import { PageHeader } from "@/shared/ui/page-header";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { GlobalLoadingOverlay } from "@/shared/ui/TetrominoLoader";

export default function Storage() {
  const { t } = useTranslation("storage");
  const { data: connections = [], isLoading, error } = useStorageConnections();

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

  if (!isLoading && connections.length === 0) {
    return (
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader title={t("page.title")} subtitle={t("page.subtitle")} />
        <EmptyState
          icon={<HardDrive className="h-12 w-12" />}
          title={t("empty.title")}
          description={t("empty.description")}
        />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-8 p-4 sm:p-6 lg:p-8">
        <PageHeader title={t("page.title")} subtitle={t("page.subtitle")} />
        <StorageTable connections={connections} isLoading={isLoading} />
      </div>
      <GlobalLoadingOverlay open={isLoading} label={t("loading")} />
    </>
  );
}
