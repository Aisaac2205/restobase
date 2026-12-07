import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, BadgeDot } from "@/shared/ui/badge";
import { cn } from "@/shared/lib/cn";
import type { StorageTestResult } from "../types";

interface TestStorageBadgeProps {
  result: StorageTestResult | null;
  isLoading: boolean;
  truncate?: boolean;
}

export default function TestStorageBadge({ result, isLoading, truncate = false }: TestStorageBadgeProps) {
  const { t } = useTranslation("storage");

  const badge = (dot: ReactNode, text: string) => (
    <Badge
      variant="outline"
      className={cn("text-text-secondary", truncate && "min-w-0 max-w-full")}
      title={truncate ? text : undefined}
    >
      {dot}
      {truncate ? <span className="min-w-0 truncate">{text}</span> : text}
    </Badge>
  );

  if (isLoading) return badge(<BadgeDot tone="info" pulse />, t("test.testing"));
  if (!result) return null;

  if (result.success) {
    // A local probe reports per path and has no single latency; object storage has one.
    const detail = result.paths
      ? ` ${t("test.pathsOk", { count: result.paths.length })}`
      : result.latencyMs !== undefined
        ? `, ${result.latencyMs}ms`
        : "";
    return badge(<BadgeDot tone="success" />, `${t("test.connected")}${detail}`);
  }

  return badge(
    <BadgeDot tone="error" />,
    t("test.error", { message: result.error ?? t("error.generic", { ns: "common" }) }),
  );
}
