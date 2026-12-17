import type { ComponentType } from "react";
import { Cloud, HardDrive, Server } from "lucide-react";
import type { StorageType } from "../types";

interface StorageTypeMeta {
  /** Key in the `storage` i18n namespace. */
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
}

/** The storage types, in the order the UI offers them. */
export const STORAGE_TYPES: readonly StorageType[] = ["r2", "s3", "local"] as const;

export const STORAGE_TYPE_META: Record<StorageType, StorageTypeMeta> = {
  r2: { labelKey: "type.r2", icon: Cloud },
  s3: { labelKey: "type.s3", icon: Server },
  local: { labelKey: "type.local", icon: HardDrive },
};

/**
 * Accessible hex swatches the admin picks from to tell storage connections
 * apart. The first three are the chart series colours (`--chart-1/2/3`); the
 * rest extend the set. Stored as the connection's `color`; shown with an inline
 * `backgroundColor` because the value is arbitrary hex, not a Tailwind class.
 */
export const STORAGE_COLORS: readonly string[] = [
  "#84CC16", // lime (--chart-1)
  "#8B5CF6", // violet (--chart-2)
  "#06B6D4", // cyan (--chart-3)
  "#F59E0B", // amber
  "#EC4899", // pink
  "#14B8A6", // teal
  "#3B82F6", // blue
  "#6B7280", // gray
] as const;
