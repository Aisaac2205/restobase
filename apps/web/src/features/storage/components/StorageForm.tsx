import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/cn";
import TestStorageBadge from "./TestStorageBadge";
import { STORAGE_COLORS, STORAGE_TYPES, STORAGE_TYPE_META } from "../lib/storage-types";
import type { CreateStorageConnectionDto, StorageTestResult, StorageType } from "../types";

interface StorageFormProps {
  onSubmit: (dto: CreateStorageConnectionDto) => Promise<void>;
  onCancel: () => void;
  isLoading: boolean;
  /** Probes the values typed so far without saving them. */
  testRaw: (dto: CreateStorageConnectionDto) => Promise<StorageTestResult>;
  /** Colours already taken, so the form opens on the first free one. */
  usedColors?: string[];
}

const inputClass =
  "w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50";
const labelClass = "text-xs font-semibold text-muted-foreground";
const MAX_LOCAL_PATHS = 3;

export default function StorageForm({ onSubmit, onCancel, isLoading, testRaw, usedColors = [] }: StorageFormProps) {
  const { t } = useTranslation("storage");

  const [name, setName] = useState("");
  const [storageType, setStorageType] = useState<StorageType>("s3");
  const [color, setColor] = useState(
    STORAGE_COLORS.find((c) => !usedColors.includes(c)) ?? STORAGE_COLORS[0],
  );
  const [endpoint, setEndpoint] = useState("");
  const [region, setRegion] = useState("");
  const [bucket, setBucket] = useState("");
  const [forcePathStyle, setForcePathStyle] = useState(false);
  const [accessKey, setAccessKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [localPaths, setLocalPaths] = useState<string[]>([""]);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  // Any edit voids the error and the last probe, which tested other values.
  const clear = () => {
    setValidationError(null);
    setTestResult(null);
  };

  const buildDto = (): CreateStorageConnectionDto => {
    const base = { name: name.trim(), storageType, color };
    if (storageType === "local") {
      return { ...base, localPaths: localPaths.map((p) => p.trim()).filter(Boolean) };
    }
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

  const validate = (): string | null => {
    if (!name.trim()) return t("form.validation.name");
    if (storageType === "local") {
      if (localPaths.map((p) => p.trim()).filter(Boolean).length === 0) {
        return t("form.validation.localPaths");
      }
      return null;
    }
    if (!endpoint.trim()) return t("form.validation.endpoint");
    if (!bucket.trim()) return t("form.validation.bucket");
    if (!accessKey.trim()) return t("form.validation.accessKey");
    if (!secretKey.trim()) return t("form.validation.secretKey");
    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) return setValidationError(error);
    setValidationError(null);
    try {
      await onSubmit(buildDto());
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("form.title.new")}</CardTitle>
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
                  <button key={type} type="button" disabled={isLoading}
                    onClick={() => { setStorageType(type); clear(); }}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-2 rounded-md border-2 px-3 py-2 text-sm font-semibold transition-all",
                      storageType === type ? "border-success bg-muted" : "border-border bg-background hover:border-muted-foreground/50",
                      isLoading && "cursor-not-allowed opacity-50",
                    )}>
                    <Icon className="size-4" />
                    {t(STORAGE_TYPE_META[type].labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className={labelClass}>{t("form.field.color")}</span>
            <div className="flex flex-wrap gap-2">
              {STORAGE_COLORS.map((c) => (
                <button key={c} type="button" disabled={isLoading} onClick={() => { setColor(c); clear(); }}
                  aria-label={t("form.color.aria", { color: c })} aria-pressed={color === c}
                  className={cn("size-7 rounded-full ring-2 ring-offset-2 ring-offset-background transition",
                    color === c ? "ring-ring" : "ring-transparent hover:ring-border")}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>

          {isObject ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field id="st-endpoint" label={t("form.field.endpoint")} value={endpoint} onChange={(v) => { setEndpoint(v); clear(); }} disabled={isLoading} placeholder="https://s3.amazonaws.com" />
              <Field id="st-region" label={t("form.field.region")} value={region} onChange={(v) => { setRegion(v); clear(); }} disabled={isLoading} placeholder="us-east-1" />
              <Field id="st-bucket" label={t("form.field.bucket")} value={bucket} onChange={(v) => { setBucket(v); clear(); }} disabled={isLoading} placeholder="my-bucket" />
              <Field id="st-access" label={t("form.field.accessKey")} value={accessKey} onChange={(v) => { setAccessKey(v); clear(); }} disabled={isLoading} />
              <Field id="st-secret" label={t("form.field.secretKey")} value={secretKey} onChange={(v) => { setSecretKey(v); clear(); }} disabled={isLoading} type="password" />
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
          <Button type="button" variant="outline" onClick={() => void handleTest()} disabled={isLoading || isTesting}>
            {isTesting ? t("form.button.testing") : t("form.button.test")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading}>
            {t("form.button.cancel")}
          </Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading ? t("form.button.creating") : t("form.button.create")}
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
