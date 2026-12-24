import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { copyErrorKey } from "../lib/copy-error";
import type { StorageReplica } from "../types";

/** The "2 of 3 copies" warning of a backup; it opens the list of paths, with why each missing one failed. */
export function StorageCopies({ copies }: { copies: StorageReplica[] }) {
  const { t } = useTranslation("dumps");
  const saved = copies.filter((copy) => copy.success).length;

  return (
    <Popover>
      <PopoverTrigger className="flex w-fit cursor-pointer items-center gap-1 rounded-sm text-[11px] font-medium text-warning underline decoration-dotted underline-offset-2 outline-none hover:decoration-solid focus-visible:ring-2 focus-visible:ring-ring">
        <AlertTriangle aria-hidden className="size-3 shrink-0" />
        {t("storage.partialCopies", { saved, total: copies.length })}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]" aria-label={t("copies.title")}>
        <p className="text-sm font-medium">{t("copies.title")}</p>
        <ul className="mt-3 space-y-3">
          {copies.map((copy) => (
            <li key={copy.index} className="flex items-start gap-2 text-xs">
              {copy.success ? (
                <CheckCircle2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
              ) : (
                <XCircle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-destructive" />
              )}
              <div className="min-w-0 space-y-0.5">
                <p className="text-muted-foreground">
                  {t("copies.path", { number: copy.index + 1 })} ·{" "}
                  {copy.success ? t("copies.saved") : t("copies.missing")}
                </p>
                <p className="font-mono [overflow-wrap:anywhere]">{copy.path}</p>
                {!copy.success && (
                  <p className="text-destructive [overflow-wrap:anywhere]">
                    {t(copyErrorKey(copy.error), { error: copy.error ?? "-" })}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
