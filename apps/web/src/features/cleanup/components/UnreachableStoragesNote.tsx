import { AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Names the storage connections a listing could not reach, so their absence is never silent. */
export function UnreachableStoragesNote({ names }: { names?: string[] }) {
  const { t } = useTranslation("cleanup");
  if (!names || names.length === 0) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning-foreground"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{t("unreachableStorages", { names: names.join(", ") })}</span>
    </div>
  );
}
