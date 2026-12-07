import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/cn";
import TestStorageBadge from "./TestStorageBadge";
import { STORAGE_COLORS, STORAGE_TYPES, STORAGE_TYPE_META } from "../lib/storage-types";
import type {
  CreateStorageConnectionDto,
  StorageConnection,
  StorageTestResult,
  StorageType,
  UpdateStorageConnectionDto,
} from "../types";

interface StorageFormProps {
  /** The connection being edited; absent when creating one. */
  connection?: StorageConnection;
  onSubmit: (dto: CreateStorageConnectionDto | UpdateStorageConnectionDto) => Promise<void>;
  onCancel: () => void;
  isLoading: boolean;
  /** Probes the values typed so far without saving them (create only). */
  testRaw: (dto: CreateStorageConnectionDto) => Promise<StorageTestResult>;
  /** Colours already taken, so a new connection opens on the first free one. */
  usedColors?: string[];
}

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50";
const labelClass = "text-xs font-semibold text-muted-foreground";
const MAX_LOCAL_PATHS = 3;

/** The API stores colours lowercased; the palette is uppercase. */
const sameColor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export default function StorageForm({
  connection,
  onSubmit,
  onCancel,
  isLoading,
  testRaw,
  usedColors = [],
}: StorageFormProps) {
  const { t } = useTranslation("storage");
  const isEditing = connection !== undefined;

  const [name, setName] = useState(connection?.name ?? "");
  // Fixed once created: the API refuses to change a connection's type.
  const [storageType, setStorageType] = useState<StorageType>(connection?.storageType ?? "s3");
  const [color, setColor] = useState(
    connection?.color ??
      STORAGE_COLORS.find((c) => !usedColors.some((used) => sameColor(used, c))) ??
      STORAGE_COLORS[0],
  );
  const [isDefault, setIsDefault] = useState(connection?.isDefault ?? false);
  const [endpoint, setEndpoint] = useState(connection?.endpoint ?? "");
  const [region, setRegion] = useState(connection?.region ?? "");
  const [bucket, setBucket] = useState(connection?.bucket ?? "");
  const [forcePathStyle, setForcePathStyle] = useState(connection?.forcePathStyle ?? false);
  // Secrets are write-only: the API never sends them back, so an edit opens them blank.
  const [accessKey, setAccessKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [localPaths, setLocalPaths] = useState<string[]>(
    connection?.localPaths?.length ? [...connection.localPaths] : [""],
  );

  const [validationError, setValidationError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  // Any edit voids the error and the last probe, which tested other values.
  const clear = () => {
    setValidationError(null);
    setTestResult(null);
  };

  const cleanPaths = () => localPaths.map((p) => p.trim()).filter(Boolean);

  const buildDto = (): CreateStorageConnectionDto => {
    const base = { name: name.trim(), storageType, color, isDefault };
    if (storageType === "local") return { ...base, localPaths: cleanPaths() };
    return {
      ...base,
      endpoint: endpoint.trim(),
      region: region.trim() || undefined,
      bucket: bucket.trim(),
      forcePathStyle,
      accessKey: accessKey.trim(),
      secretKey,
    };
  };

  // Only what the API accepts for this type. A blank field is left out, not sent
  // empty: the API refuses empty values and keeps the stored one when it is absent.
  const buildUpdate = (): UpdateStorageConnectionDto => {
    const base = { name: name.trim(), color, isDefault };
    if (storageType === "local") return { ...base, localPaths: cleanPaths() };
    return {
      ...base,
      endpoint: endpoint.trim(),
      region: region.trim() || undefined,
      bucket: bucket.trim(),
      forcePathStyle,
      accessKey: accessKey.trim() || undefined,
      secretKey: secretKey.trim() ? secretKey : undefined,
    };
  };

  const validate = (): string | null => {
    if (!name.trim()) return t("form.validation.name");
    if (storageType === "local") {
      return cleanPaths().length === 0 ? t("form.validation.localPaths") : null;
    }
    if (!endpoint.trim()) return t("form.validation.endpoint");
    if (!bucket.trim()) return t("form.validation.bucket");
    // Editing, blank secrets mean "keep the stored ones".
    if (!isEditing && !accessKey.trim()) return t("form.validation.accessKey");
    if (!isEditing && !secretKey.trim()) return t("form.validation.secretKey");
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) return setValidationError(error);
    setValidationError(null);
    try {
      await onSubmit(isEditing ? buildUpdate() : buildDto());
    } catch {
      // Surfaced by the parent via mutation state.
    }
  };

  // Validated like a submit, so the probe never runs on a half-filled config.
  const handleTest = async () => {
    const error = validate();
    if (error) return setValidationError(error);
    setValidationError(null);
    setIsTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testRaw(buildDto()));
    } catch {
      setTestResult({ success: false, error: t("test.requestError") });
    } finally {
      setIsTesting(false);
    }
  };

  const setPath = (index: number, value: string) => {
    setLocalPaths((prev) => prev.map((p, i) => (i === index ? value : p)));
    clear();
  };

  const isObject = storageType !== "local";
  const secretPlaceholder = isEditing ? t("form.placeholder.keepSecret") : undefined;
  const submitLabel = isLoading
    ? t(isEditing ? "form.button.saving" : "form.button.creating")
    : t(isEditing ? "form.button.save" : "form.button.create");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isEditing ? t("form.title.edit") : t("form.title.new")}</CardTitle>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="st-name" className={labelClass}>{t("form.field.name")}</label>
            <input id="st-name" className={inputClass} value={name} disabled={isLoading}
              onChange={(e) => { setName(e.target.value); clear(); }} placeholder={t("form.placeholder.name")} />
          </div>

          <div className="flex flex-col gap-1">
            <span className={labelClass}>{t("form.field.type")}</span>
            <div className="flex gap-2">
              {STORAGE_TYPES.map((type) => {
                const Icon = STORAGE_TYPE_META[type].icon;
                return (
                  <button key={type} type="button" disabled={isLoading || isEditing}
                    onClick={() => { setStorageType(type); clear(); }}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-2 rounded-md border-2 px-3 py-2 text-sm font-semibold transition-all",
                      storageType === type ? "border-success bg-muted" : "border-border bg-background hover:border-muted-foreground/50",
                      (isLoading || isEditing) && "cursor-not-allowed opacity-50",
                    )}>
                    <Icon className="size-4" />
                    {t(STORAGE_TYPE_META[type].labelKey)}
                  </button>
                );
              })}
            </div>
            {isEditing && <p className="text-xs text-muted-foreground">{t("form.type.locked")}</p>}
          </div>

          <div className="flex flex-col gap-1">
            <span className={labelClass}>{t("form.field.color")}</span>
            <div className="flex flex-wrap gap-2">
              {STORAGE_COLORS.map((c) => (
                <button key={c} type="button" disabled={isLoading} onClick={() => { setColor(c); clear(); }}
                  aria-label={t("form.color.aria", { color: c })} aria-pressed={sameColor(color, c)}
                  className={cn("size-7 rounded-full ring-2 ring-offset-2 ring-offset-background transition",
                    sameColor(color, c) ? "ring-ring" : "ring-transparent hover:ring-border")}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isDefault} disabled={isLoading}
              onChange={(e) => { setIsDefault(e.target.checked); clear(); }} />
            {t("form.field.isDefault")}
          </label>

          {isObject ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field id="st-endpoint" label={t("form.field.endpoint")} value={endpoint} onChange={(v) => { setEndpoint(v); clear(); }} disabled={isLoading} placeholder="https://s3.amazonaws.com" />
              <Field id="st-region" label={t("form.field.region")} value={region} onChange={(v) => { setRegion(v); clear(); }} disabled={isLoading} placeholder="us-east-1" />
              <Field id="st-bucket" label={t("form.field.bucket")} value={bucket} onChange={(v) => { setBucket(v); clear(); }} disabled={isLoading} placeholder="my-bucket" />
              <Field id="st-access" label={t("form.field.accessKey")} value={accessKey} onChange={(v) => { setAccessKey(v); clear(); }} disabled={isLoading} placeholder={secretPlaceholder} />
              <Field id="st-secret" label={t("form.field.secretKey")} value={secretKey} onChange={(v) => { setSecretKey(v); clear(); }} disabled={isLoading} type="password" placeholder={secretPlaceholder} />
              <label className="flex items-center gap-2 self-end text-sm">
                <input type="checkbox" checked={forcePathStyle} disabled={isLoading}
                  onChange={(e) => { setForcePathStyle(e.target.checked); clear(); }} />
                {t("form.field.forcePathStyle")}
              </label>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className={labelClass}>{t("form.field.localPaths")}</span>
              {localPaths.map((path, index) => (
                <div key={index} className="flex gap-2">
                  <input className={inputClass} value={path} disabled={isLoading}
                    onChange={(e) => setPath(index, e.target.value)} placeholder={t("form.localPath.placeholder")} />
                  {localPaths.length > 1 && (
                    <Button type="button" variant="outline" disabled={isLoading}
                      onClick={() => setLocalPaths((prev) => prev.filter((_, i) => i !== index))}>
                      {t("form.localPath.remove")}
                    </Button>
                  )}
                </div>
              ))}
              {localPaths.length < MAX_LOCAL_PATHS && (
                <Button type="button" variant="outline" className="self-start" disabled={isLoading}
                  onClick={() => setLocalPaths((prev) => [...prev, ""])}>
                  {t("form.localPath.add")}
                </Button>
              )}
              <p className="text-xs text-muted-foreground">{t("form.local.hint")}</p>
            </div>
          )}

          {(isTesting || testResult) && <TestStorageBadge result={testResult} isLoading={isTesting} />}
          {validationError && (
            <div className="rounded-md border border-error-border bg-error-bg px-3 py-2 text-sm text-error-foreground">
              {validationError}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          {/* An edit cannot be probed unsaved (no secrets client-side): save, then test the row. */}
          {!isEditing && (
            <Button type="button" variant="outline" onClick={() => void handleTest()} disabled={isLoading || isTesting}>
              {isTesting ? t("form.button.testing") : t("form.button.test")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading}>
            {t("form.button.cancel")}
          </Button>
          <Button type="submit" disabled={isLoading}>
            {submitLabel}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function Field({ id, label, value, onChange, disabled, placeholder, type = "text" }: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  disabled: boolean; placeholder?: string; type?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input id={id} className={inputClass} type={type} value={value} disabled={disabled}
        placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
