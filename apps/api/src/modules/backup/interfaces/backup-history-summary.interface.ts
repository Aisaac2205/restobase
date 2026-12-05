export interface BackupHistorySummaryTopConnection {
  id: string;
  name: string | null;
  count: number;
}

export interface BackupHistorySummary {
  total: number;
  totalSizeMb: number;
  lastBackupAt: string | null;
  topConnection: BackupHistorySummaryTopConnection | null;
}
