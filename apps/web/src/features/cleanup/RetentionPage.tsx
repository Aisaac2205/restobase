import { useId, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDateTimeShort as formatDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { PageHeader } from "@/shared/ui/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { useConnections } from "@/features/connections/hooks/useConnections";
import { useConnectionRetention } from "./hooks/useConnectionRetention";

type PresetId = "7" | "14" | "30" | "90" | "unlimited";

const PRESET_OPTIONS: { id: PresetId; labelKey: string }[] = [
  { id: "7", labelKey: "retention.preset.days_7" },
  { id: "14", labelKey: "retention.preset.days_14" },
  { id: "30", labelKey: "retention.preset.days_30" },
  { id: "90", labelKey: "retention.preset.days_90" },
  { id: "unlimited", labelKey: "retention.preset.unlimited" },
];

/** Candidates shown before the user asks for the rest. */
const CANDIDATES_PREVIEW = 10;

// One grid for every row, at every width: label | keep forever | days.
const rowGrid = "grid grid-cols-[minmax(0,1fr)_auto_5rem] items-center gap-x-3";

const inputClass =
  "h-11 w-full rounded-md border border-input bg-background px-2 text-center text-base tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:text-xs";

/** Retention policy of one connection: edit it, see its impact, run it. */
export default function RetentionPage() {
  const { t, i18n } = useTranslation("cleanup");
  const { slug = "" } = useParams<{ slug: string }>();
  const { data: connections = [] } = useConnections();
  const connection = connections.find((c) => c.slug === slug);
  const selectLabelId = useId();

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
    nextSweepAt,
  } = useConnectionRetention(slug);

  const [showCandidates, setShowCandidates] = useState(false);
  // The Select is the only control that decides whether the per-category list
  // shows. Mixed values force it open; once open it stays open while editing.
  const [customMode, setCustomMode] = useState(false);
  if (activePreset === "custom" && !customMode) setCustomMode(true);
  const showRows = customMode || activePreset === "custom";
  const selectValue = showRows ? "custom" : activePreset;

  const onSelect = (value: string) => {
    if (value === "custom") {
      setCustomMode(true);
      return;
    }
    setCustomMode(false);
    applyPreset(value as PresetId);
  };

  // Oldest first across categories (each category already arrives oldest first).
  const shownCandidates = useMemo(
    () =>
      preview
        .flatMap((p) => p.candidates ?? [])
        .sort((a, b) => a.lastModified.localeCompare(b.lastModified)),
    [preview],
  );
  const visibleCandidates = showCandidates
    ? shownCandidates
    : shownCandidates.slice(0, CANDIDATES_PREVIEW);
  const deletableCount = useMemo(
    () => preview.reduce((sum, p) => sum + (p.totalCandidates ?? p.candidates?.length ?? 0), 0),
    [preview],
  );
  const totalProtected = useMemo(
    () => preview.reduce((sum, p) => sum + (p.protectedCount ?? 0), 0),
    [preview],
  );

  const name = connection?.name ?? slug;
  const presetLabel = PRESET_OPTIONS.find((p) => p.id === activePreset);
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
          className="group inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
        >
          <ChevronLeft
            className="-ml-1 size-5 transition-transform duration-150 ease-out group-hover:-translate-x-0.5 motion-reduce:transition-none"
            strokeWidth={2.5}
            aria-hidden="true"
          />
          {t("retention.back")}
        </Link>
        <PageHeader
          title={t("retention.dialogTitle", { name })}
          subtitle={t("retention.dialogDescription")}
        />
      </div>

      {/* One column, two plain sections split by a divider: no cards, no dead space. */}
      <div className="max-w-4xl space-y-8">
        {/* Policy */}
        <section className="space-y-4" aria-labelledby={selectLabelId}>
          <div className="space-y-0.5">
            <h2 id={selectLabelId} className="text-sm font-semibold text-text-primary">
              {t("retention.preset.label")}
            </h2>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              {hasSavedPolicy && !isDirty ? (
                <>
                  <CheckCircle2 className="size-3 shrink-0 text-success" aria-hidden="true" />
                  {nextSweepAt
                    ? t("retention.policyAppliedAt", {
                        time: new Date(nextSweepAt).toLocaleTimeString(i18n.language, {
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                      })
                    : t("retention.policyApplied")}
                </>
              ) : isDirty ? (
                t("retention.unsaved")
              ) : (
                t("retention.notConfigured")
              )}
            </p>
          </div>

          {/* Policy band: the rule and its save action share a row from sm up. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Select value={selectValue} onValueChange={onSelect} disabled={isLoading || isSaving}>
              <SelectTrigger aria-labelledby={selectLabelId} className="sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESET_OPTIONS.map((preset) => (
                  <SelectItem key={preset.id} value={preset.id}>
                    {t(preset.labelKey)}
                  </SelectItem>
                ))}
                <SelectItem value="custom">{t("retention.preset.custom")}</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={isLoading || isSaving || !isDirty}
              className="h-11 w-full sm:h-9 sm:w-auto"
            >
              {isSaving && (
                <Loader2 className="mr-1 size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              )}
              {isSaving ? t("retention.saving") : t("retention.savePolicy")}
            </Button>
          </div>

          {showRows ? (
            <div className="max-w-md space-y-2 animate-in fade-in-0 slide-in-from-top-1 duration-150 ease-out motion-reduce:animate-none">
              <p className="text-xs text-muted-foreground">{t("retention.advanced.hint")}</p>
              <div className="divide-y divide-border/50">
                <div
                  className={cn(
                    rowGrid,
                    "pb-1.5 text-xs font-medium text-muted-foreground",
                  )}
                >
                  <span>{t("retention.columns.category")}</span>
                  <span className="text-center">{t("retention.columns.keep")}</span>
                  <span className="text-center">{t("retention.columns.days")}</span>
                </div>
                {rows.map((row) => {
                  const valueId = `retention-days-${row.category}`;
                  const keepId = `retention-keep-${row.category}`;
                  return (
                    <div key={row.category} className={cn(rowGrid, "min-h-11 py-1 sm:min-h-0")}>
                      <label htmlFor={valueId} className="truncate text-sm text-text-primary">
                        {t(`category.${row.category}`)}
                      </label>
                      <label
                        htmlFor={keepId}
                        className="flex min-h-11 cursor-pointer select-none items-center justify-center px-2 sm:min-h-0"
                      >
                        <input
                          id={keepId}
                          type="checkbox"
                          aria-label={t("retention.keepForeverFor", {
                            category: t(`category.${row.category}`),
                          })}
                          checked={row.keepForever}
                          onChange={(e) =>
                            updateRow(row.category, { keepForever: e.target.checked })
                          }
                          disabled={isSaving}
                          className="size-4 rounded border-input text-primary focus:ring-1 focus:ring-ring"
                        />
                      </label>
                      <input
                        id={valueId}
                        className={inputClass}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        value={row.days}
                        onChange={(e) => updateRow(row.category, { days: e.target.value })}
                        disabled={isSaving || row.keepForever}
                      />
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">{t("retention.columns.help")}</p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("retention.summary.all", {
                value: presetLabel ? t(presetLabel.labelKey) : "",
              })}
            </p>
          )}

          {validationError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {validationError}
            </div>
          )}

        </section>

        {/* Impact */}
        <section className="space-y-4 border-t border-border/60 pt-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">
              {t("retention.impact.title")}
            </h2>
            {previewLoading && prunable.length > 0 && (
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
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
              <div className="space-y-1.5">
                {/* One dominant figure; everything else is secondary and muted. */}
                <p className="text-lg font-semibold tabular-nums text-text-primary">
                  {t("retention.impact.total", { count: totalCount, mb: totalMb.toFixed(2) })}
                </p>
                {totalProtected > 0 && (
                  <p className="text-muted-foreground">
                    {t("candidates.protectedCount", { count: totalProtected })}
                  </p>
                )}
                <p className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                  {prunable.map((item) => (
                    <span key={item.category} className="tabular-nums">
                      <span className="text-text-primary">{t(`category.${item.category}`)}</span>{" "}
                      {item.count} ({item.totalSizeMb.toFixed(1)} MB)
                    </span>
                  ))}
                </p>
              </div>
            ) : null}
          </div>

          {deletableCount > 0 && (
            <div className="space-y-1 border-t border-border/60 pt-4">
              <h3 className="text-sm font-semibold text-text-primary">
                {t("retention.candidates.title", { count: deletableCount })}
              </h3>
              {/* No inner scroll: the page scrolls, so nothing hides under a scrollbar. */}
              <ul id="retention-candidates" className="divide-y divide-border/40 text-xs">
                {visibleCandidates.map((candidate, idx) => (
                  <li key={candidate.fileKey || idx} className="min-w-0 py-2">
                    <p
                      className="truncate font-mono text-text-primary"
                      title={candidate.fileKey}
                    >
                      {candidate.fileKey.split("/").pop() || candidate.fileKey}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDate(candidate.lastModified)},{" "}
                      {(candidate.sizeBytes / (1024 * 1024)).toFixed(2)} MB,{" "}
                      {t(`reason.${candidate.reason}`, { defaultValue: candidate.reason })}
                    </p>
                  </li>
                ))}
              </ul>
              {shownCandidates.length > CANDIDATES_PREVIEW && (
                <button
                  type="button"
                  onClick={() => setShowCandidates((prev) => !prev)}
                  aria-expanded={showCandidates}
                  aria-controls="retention-candidates"
                  className="flex min-h-11 items-center gap-1.5 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:min-h-8"
                >
                  {showCandidates ? (
                    <EyeOff className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="size-3.5" aria-hidden="true" />
                  )}
                  {showCandidates
                    ? t("retention.candidates.showLess")
                    : t("retention.candidates.showAll", { count: shownCandidates.length })}
                </button>
              )}
              {showCandidates && deletableCount > shownCandidates.length && (
                <p className="text-xs text-muted-foreground">
                  {t("candidates.more", { count: deletableCount - shownCandidates.length })}
                </p>
              )}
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
        </section>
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
            <Button
              type="button"
              variant="destructive"
              disabled={isRunning}
              onClick={() => void handleRunCleanup()}
            >
              {t("retention.confirm.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
