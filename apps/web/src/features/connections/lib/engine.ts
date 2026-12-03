import type { Connection } from "../types";

type DbType = Connection["dbType"];

/** Placeholders that hint the usual port and user of each engine. */
export const ENGINE_DEFAULTS: Record<DbType, { port: string; username: string }> = {
  postgres: { port: "5432", username: "postgres" },
  mysql: { port: "3306", username: "root" },
};

/** Whole number in 1-65535, as the API enforces; rejects 1.5, 1e3 and negatives. */
export function isValidPort(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const port = Number(trimmed);
  return port >= 1 && port <= 65535;
}
