import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDateTimeShort as formatDate } from "@/lib/format";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { useConnections } from "@/features/connections/hooks/useConnections";
import { useConnectionRetention } from "./hooks/useConnectionRetention";

const PRESET_OPTIONS: { id: "7" | "14" | "30" | "90" | "unlimited"; labelKey: string }[] = [
  { id: "7", labelKey: "retention.preset.days_7" },
  { id: "14", labelKey: "retention.preset.days_14" },
  { id: "30", labelKey: "retention.preset.days_30" },
  { id: "90", labelKey: "retention.preset.days_90" },
  { id: "unlimited", labelKey: "retention.preset.unlimited" },
];

const inputClass =
  "h-11 w-20 rounded-md border border-input bg-background px-2.5 text-center text-base tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:text-xs";

/** Retention policy of one connection: edit it, see its impact, run it. */
export default function RetentionPage() {
  const { t } = useTranslation("cleanup");
  const { slug = "" } = useParams<{ slug: string }>();
  const { data: connections = [] } = useConnections();
  const connection = connections.find((c) => c.slug === slug);

  const {
    rows,
    activePreset,
    applyPreset,
    updateRow,
    handleSave,
    handleRunCleanup,
    isDirty,
    hasSavedPolicy,
    preview,
    prunable,
    totalCount,
    totalMb,
    previewLoading,
    previewError,
    previewInvalid,
    previewSettled,
    refetchPreview,
    canRun,
    isSaving,
    isRunning,
    runProgress,
    lastRun,
    dismissRun,
    confirmOpen,
    setConfirmOpen,
    validationError,
    isLoading,
  } = useConnectionRetention(slug);

  const [showCandidates, setShowCandidates] = useState(false);

  const allCandidates = useMemo(
    () => preview.flatMap((p) => p.candidates ?? []),
    [preview],
  );
  const totalProtected = useMemo(
    () => preview.reduce((sum, p) => sum + (p.protectedCount ?? 0), 0),
    [preview],
  );

  const name = connection?.name ?? slug;
  const lastRunSummary = lastRun?.result
    ? {
        deleted: lastRun.result.reduce((s, i) => s + i.deleted, 0),
        freed: lastRun.result.reduce((s, i) => s + i.freedMb, 0).toFixed(2),
      }
    : null;

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="space-y-3">
        <Link
          to="/cleanup"
          className="inline-flex min-h-11 items-center gap-1.5 rounded text-sm text-muted-foreground transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:min-h-0"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("retention.back")}
        </Link>
        <PageHeader
          title={t("retention.dialogTitle", { name })}
          subtitle={t("retention.dialogDescription")}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start">
        {/* Policy */}
        <Card>
          <CardContent className="space-y-5 p-4 sm:p-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">
                  {t("retention.preset.label")}
                </h2>
                {hasSavedPolicy && !isDirty && (
                  <span className="flex items-center gap-1 text-[11px] font-medium text-success">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    {t("retention.policyApplied")}
                  </span>
                )}
              </div>
              <div
                role="group"
                aria-label={t("retention.preset.label")}
                className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-3"
              >
                {PRESET_OPTIONS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isLoading || isSaving}
                    aria-pressed={activePreset === preset.id}
                    onClick={() => applyPreset(preset.id)}
                    className={cn(
                      "flex h-11 items-center justify-center rounded-md border text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring max-sm:last:col-span-2 sm:h-9",
                      activePreset === preset.id
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-card text-text-secondary hover:border-text-secondary/40 hover:bg-muted/50",
                    )}
                  >
                    {t(preset.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-border/60 pt-4">
              <div>
                <h3 className="text-xs font-semibold text-text-primary">
                  {t("retention.advanced.toggle")}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  {t("retention.advanced.hint")}
                </p>
              </div>
              <div className="divide-y divide-border/40 rounded-lg border border-border/80 bg-background">
                {rows.map((row) => {
                  const valueId = `retention-days-${row.category}`;
                  const keepId = `retention-keep-${row.category}`;
                  return (
                    <div
                      key={row.category}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3.5 py-2.5"
                    >
                      <label htmlFor={valueId} className="text-xs font-medium text-text-primary">
                        {t(`category.${row.category}`)}
                      </label>
                      <div className="flex items-center gap-3">
                        <label
                          htmlFor={keepId}
                          className="flex min-h-11 cursor-pointer select-none items-center gap-1.5 text-xs text-muted-foreground sm:min-h-0"
                        >
                          <input
                            id={keepId}
                            type="checkbox"
                            checked={row.keepForever}
                            onChange={(e) =>
                              updateRow(row.category, { keepForever: e.target.checked })
                            }
                            disabled={isSaving}
                            className="size-4 rounded border-input text-primary focus:ring-1 focus:ring-ring"
                          />
                          {t("retention.keepForever")}
                        </label>
                        {!row.keepForever && (
                          <div className="flex items-center gap-1.5">
                            <input
                              id={valueId}
                              className={inputClass}
                              type="number"
                              inputMode="numeric"
                              min={1}
                              step={1}
                              value={row.days}
                              onChange={(e) => updateRow(row.category, { days: e.target.value })}
                              disabled={isSaving}
                            />
                            <span className="text-[11px] text-muted-foreground">
                              {t("retention.days")}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {validationError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {validationError}
              </div>
            )}

            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={isLoading || isSaving || !isDirty}
              className="h-11 w-full sm:h-9"
            >
              {isSaving && <Loader2 className="mr-1 size-3.5 animate-spin" aria-hidden="true" />}
              {isSaving ? t("retention.saving") : t("retention.savePolicy")}
            </Button>
          </CardContent>
        </Card>

        {/* Impact */}
        <Card>
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">
                {t("retention.impact.title")}
              </h2>
              {previewLoading && prunable.length > 0 && (
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  {t("retention.impact.calculating")}
                </span>
              )}
            </div>

            <div className="text-xs">
              {previewLoading && prunable.length === 0 ? (
                <div
                  data-testid="retention-preview-skeleton"
                  role="status"
                  aria-label={t("retention.impact.calculating")}
                  className="space-y-2 py-1"
                >
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ) : previewError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-destructive"
                >
                  <span>{t("retention.impact.error")}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => refetchPreview()}>
                    {t("retention.impact.retry")}
                  </Button>
                </div>
              ) : previewInvalid ? (
                <p className="py-1 text-muted-foreground">{t("retention.impact.invalid")}</p>
              ) : previewSettled && prunable.length === 0 ? (
                <div className="flex items-center gap-2 py-1 text-muted-foreground">
                  <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{t("retention.impact.empty")}</span>
                </div>
              ) : prunable.length > 0 ? (
                <div className="space-y-3">
                  <p className="font-medium text-text-primary">
                    {t("retention.impact.total", { count: totalCount, mb: totalMb.toFixed(2) })}
                    {totalProtected > 0 && (
                      <span className="font-normal text-muted-foreground">
                        {" · "}
                        {t("candidates.protectedCount", { count: totalProtected })}
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {prunable.map((item) => (
                      <span
                        key={item.category}
                        className="inline-flex items-center gap-1 rounded border border-border/60 bg-background/80 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                      >
                        <span className="font-sans font-medium text-text-primary">
                          {t(`category.${item.category}`)}:
                        </span>
                        <span>{item.count}</span>
                        <span className="text-[10px] text-muted-foreground/80">
                          ({item.totalSizeMb.toFixed(1)} MB)
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {allCandidates.length > 0 && (
              <div className="border-t border-border/40 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCandidates((prev) => !prev)}
                  aria-expanded={showCandidates}
                  aria-controls="retention-candidates"
                  className="flex min-h-11 items-center gap-1.5 rounded text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring lg:hidden"
                >
                  {showCandidates ? (
                    <EyeOff className="size-3" aria-hidden="true" />
                  ) : (
                    <Eye className="size-3" aria-hidden="true" />
                  )}
                  {showCandidates
                    ? t("candidates.hideDetails")
                    : `${t("candidates.viewDetails")} (${allCandidates.length})`}
                </button>
                <ul
                  id="retention-candidates"
                  className={cn(
                    "mt-1 max-h-72 space-y-1 overflow-y-auto text-[11px] lg:mt-0 lg:block lg:max-h-[28rem]",
                    showCandidates ? "block" : "hidden",
                  )}
                >
                  {allCandidates.map((candidate, idx) => (
                    <li
                      key={candidate.fileKey || idx}
                      className="flex flex-col items-start gap-1 rounded px-1.5 py-1.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate font-mono text-[11px] text-text-primary"
                          title={candidate.fileKey}
                        >
                          {candidate.fileKey.split("/").pop() || candidate.fileKey}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDate(candidate.lastModified)} ·{" "}
                          {(candidate.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                      {candidate.isProtected ? (
                        <Badge
                          variant="outline"
                          className="flex shrink-0 items-center gap-1 border-success-border bg-success-bg text-[11px] text-success-foreground"
                        >
                          <ShieldCheck className="size-3" aria-hidden="true" />
                          {t(`reason.${candidate.reason}`, { defaultValue: candidate.reason })}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="shrink-0 border-warning-border bg-warning-bg text-[11px] text-warning-foreground"
                        >
                          {t(`reason.${candidate.reason}`, { defaultValue: candidate.reason })}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Run: progress while it runs, the outcome afterwards. */}
            <div className="space-y-3 border-t border-border/60 pt-4">
              {isRunning ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5" role="status">
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      {runProgress && runProgress.total > 0
                        ? t("retention.progress.deleting", {
                            processed: runProgress.processed,
                            total: runProgress.total,
                          })
                        : t("retention.progress.preparing")}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={t("retention.running")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={runProgress?.percent ?? 0}
                    aria-valuetext={
                      runProgress && runProgress.total > 0
                        ? t("retention.progress.deleting", {
                            processed: runProgress.processed,
                            total: runProgress.total,
                          })
                        : t("retention.progress.preparing")
                    }
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none"
                      style={{ transform: `scaleX(${(runProgress?.percent ?? 0) / 100})` }}
                    />
                  </div>
                </div>
              ) : lastRun ? (
                <div
                  role="status"
                  className="flex items-start justify-between gap-2 text-xs text-muted-foreground"
                >
                  <span className={cn(lastRun.state === "failed" && "text-destructive")}>
                    {lastRun.state === "failed"
                      ? t("retention.lastRun.failed", { error: lastRun.error ?? "" })
                      : t("retention.lastRun.done", {
                          deleted: lastRunSummary?.deleted ?? 0,
                          freed: lastRunSummary?.freed ?? "0.00",
                        })}
                  </span>
                  <button
                    type="button"
                    onClick={dismissRun}
                    aria-label={t("retention.lastRun.dismiss")}
                    className="-my-3 flex size-11 shrink-0 items-center justify-center rounded hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:-my-1.5 sm:size-8"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {isDirty && previewSettled && prunable.length > 0 && !isRunning && (
                <p className="text-[11px] text-muted-foreground">{t("retention.saveBeforeRun")}</p>
              )}

              {(canRun || isRunning) && (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isRunning || isSaving}
                  onClick={() => setConfirmOpen(true)}
                  className="h-11 w-full sm:h-9 sm:w-auto"
                >
                  {isRunning ? (
                    <Loader2 className="mr-1 size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Trash2 className="mr-1 size-3.5" aria-hidden="true" />
                  )}
                  {isRunning ? t("retention.running") : t("retention.runNow")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* The only dialog of the screen: confirm the irreversible run. */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
              {t("retention.confirm.title")}
            </DialogTitle>
            <DialogDescription>{t("retention.confirm.description")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("retention.confirm.cancel")}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleRunCleanup()}>
              {t("retention.confirm.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
