import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DumpsStats } from "../DumpsStats";
import type { BackupHistorySummary } from "../../types";

const summary: BackupHistorySummary = {
  total: 137,
  totalSizeMb: 2048,
  lastBackupAt: "2026-10-01T02:03:00Z",
  topConnection: { id: "conn-1", name: "Orders DB", count: 80 },
};

describe("DumpsStats", () => {
  it("lays the cards out two by two on a phone and in one row from lg, like the dashboard KPIs", () => {
    const { container } = render(<DumpsStats summary={summary} />);

    const grid = container.firstElementChild as HTMLElement;
    expect(grid).toHaveClass("grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4", { exact: true });
    expect(grid.children).toHaveLength(4);
    for (const item of Array.from(grid.children)) {
      expect(item).toHaveClass("h-full");
    }
  });

  it("clamps the most backed up connection name, free text of any length, to two lines on a phone", () => {
    render(<DumpsStats summary={summary} />);

    expect(screen.getByText("Orders DB")).toHaveClass("max-sm:line-clamp-2", "sm:truncate");
    expect(screen.getByText("137")).not.toHaveClass("max-sm:line-clamp-2");
  });

  it("shows summary totals across all pages and formats total space", () => {
    render(<DumpsStats summary={summary} />);

    expect(screen.getByText("137")).toBeInTheDocument();
    expect(screen.getByText("2.00 GB")).toBeInTheDocument();
  });

  it("says the connection was deleted when topConnection has no name", () => {
    render(
      <DumpsStats
        summary={{
          ...summary,
          topConnection: { id: "gone-1", name: null, count: 5 },
        }}
      />,
    );

    expect(screen.getByText("Conexión eliminada")).toBeInTheDocument();
  });

  it("shows N/A when there are no completed backups", () => {
    render(
      <DumpsStats
        summary={{
          total: 3,
          totalSizeMb: 0,
          lastBackupAt: null,
          topConnection: null,
        }}
      />,
    );

    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getAllByText("N/A")).toHaveLength(2);
  });
});
