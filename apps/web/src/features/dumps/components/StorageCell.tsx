import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import cloudflareSvg from "@/shared/assets/Cloudflare.svg";
import { STORAGE_TYPE_META } from "@/features/storage/lib/storage-types";
import type { BackupJob } from "../types";

/**
 * Where a backup was written: the storage connection's colour, its type and
 * its name, plus a warning when a storage with several copies (Local) did not
 * get the dump on every path. Jobs from before storage connections show the
 * `R2_*` bucket they were written to.
 */
export function StorageCell({ job }: { job: BackupJob }) {
  const { t } = useTranslation("dumps");

  if (!job.storageName) {
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        <img src={cloudflareSvg} alt="Cloudflare R2" className="h-4 w-4 shrink-0" />
        <span className="truncate text-xs text-muted-foreground">{t("storage.legacy")}</span>
      </div>
    );
  }

  const Icon = job.storageType ? STORAGE_TYPE_META[job.storageType].icon : null;
  const copies = job.storageReplicas ?? [];
  const missing = copies.filter((copy) => !copy.success);

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          aria-hidden
          data-testid="dump-storage-swatch"
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: job.storageColor ?? undefined }}
        />
        {job.storageType === "r2" ? (
          <img src={cloudflareSvg} alt="" aria-hidden className="h-3.5 w-3.5 shrink-0" />
        ) : (
          Icon && <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate text-xs" title={job.storageName}>
          {job.storageName}
        </span>
      </div>
      {missing.length > 0 && (
        <span
          className="flex items-center gap-1 text-[11px] font-medium text-warning"
          title={t("storage.missingPaths", { paths: missing.map((copy) => copy.path).join(", ") })}
        >
          <AlertTriangle aria-hidden className="size-3 shrink-0" />
          {t("storage.partialCopies", { saved: copies.length - missing.length, total: copies.length })}
        </span>
      )}
    </div>
  );
}
