import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import {
  formatDate,
  formatDateTime,
  formatDateTimeShort,
  formatRelativeTime,
  formatUpcomingTime,
  nextRunParts,
} from "../format";

const NOW = new Date("2026-12-03T12:00:00Z");
const hoursFromNow = (hours: number) =>
  new Date(NOW.getTime() + hours * 3_600_000).toISOString();

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  await i18n.changeLanguage("en");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("date formatters with an unusable value", () => {
  it.each([
    ["formatDate", formatDate],
    ["formatDateTime", formatDateTime],
    ["formatDateTimeShort", formatDateTimeShort],
  ])("%s shows a dash instead of throwing on an invalid date", (_name, fn) => {
    expect(fn("not-a-date")).toBe("-");
    expect(fn(null)).toBe("-");
  });

  it("formatRelativeTime, formatUpcomingTime and nextRunParts show a dash for an invalid date", () => {
    expect(formatRelativeTime("not-a-date")).toBe("-");
    expect(formatUpcomingTime("not-a-date")).toBe("-");
    expect(nextRunParts("not-a-date")).toEqual({ value: "-", unit: "" });
  });
});

describe("formatRelativeTime", () => {
  it("describes a past moment", () => {
    expect(formatRelativeTime(hoursFromNow(-2))).toBe("2 hours ago");
  });

  it("describes a future moment instead of reading it as seconds ago", () => {
    expect(formatRelativeTime(hoursFromNow(2))).toBe("in 2 hours");
  });

  it("follows the interface language", async () => {
    await i18n.changeLanguage("es");

    expect(formatRelativeTime(hoursFromNow(-2))).toBe("hace 2 horas");
    expect(formatRelativeTime(hoursFromNow(2))).toBe("dentro de 2 horas");
  });
});
