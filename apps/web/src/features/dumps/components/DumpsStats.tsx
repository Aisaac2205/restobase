import { StatCard } from "@/shared/ui/stat-card";
import { Stagger, StaggerItem } from "@/shared/ui/motion/Stagger";
import { Database, HardDrive, Calendar, Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/cn";
import { formatDate, formatSizeMb } from "@/shared/lib/format";
import type { BackupHistorySummary } from "../types";

interface DumpsStatsProps {
  summary?: BackupHistorySummary;
  isPlaceholderData?: boolean;
}

export function DumpsStats({ summary, isPlaceholderData }: DumpsStatsProps) {
  const { t } = useTranslation(["dumps", "common"]);

  const total = summary?.total ?? 0;
  const totalSizeMb = summary?.totalSizeMb ?? 0;
  const lastBackupLabel = summary?.lastBackupAt
    ? formatDate(summary.lastBackupAt, { day: "2-digit", month: "short" })
    : "N/A";
  const topConn = summary?.topConnection ?? null;

  return (
    <Stagger
      className={cn(
        "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4",
        isPlaceholderData && "opacity-60 transition-opacity",
      )}
    >
      <StaggerItem className="h-full">
        <StatCard
          variant="outlined"
          label={t("label.totalBackups")}
          value={total}
          icon={<Database className="h-4 w-4" />}
        />
      </StaggerItem>
      <StaggerItem className="h-full">
        <StatCard
          variant="outlined"
          label={t("label.totalSpace")}
          value={formatSizeMb(totalSizeMb)}
          icon={<HardDrive className="h-4 w-4" />}
        />
      </StaggerItem>
      <StaggerItem className="h-full">
        <StatCard
          variant="outlined"
          label={t("label.lastBackup")}
          value={lastBackupLabel}
          icon={<Calendar className="h-4 w-4" />}
        />
      </StaggerItem>
      <StaggerItem className="h-full">
        <StatCard
          variant="outlined"
          label={t("label.mostBacked")}
          value={topConn ? (topConn.name ?? t("common:connection.deleted")) : "N/A"}
          truncate
          icon={<Server className="h-4 w-4" />}
        />
      </StaggerItem>
    </Stagger>
  );
}
