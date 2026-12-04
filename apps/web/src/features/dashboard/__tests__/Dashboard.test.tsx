import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "../index";

const mockUseDashboard = vi.fn();
const mockUseConnectionStats = vi.fn();
const mockUseDailyAnalytics = vi.fn();
const mockUseRecentFailures = vi.fn();

vi.mock("../hooks", () => ({
  useDashboard: () => mockUseDashboard(),
  useConnectionStats: () => mockUseConnectionStats(),
  useDailyAnalytics: (...args: unknown[]) => mockUseDailyAnalytics(...args),
  useRecentFailures: () => mockUseRecentFailures(),
}));

vi.mock("../components/KpiGrid", () => ({ KpiGrid: () => null }));
vi.mock("../components/DumpDurationChart", () => ({ DumpDurationChart: () => null }));
vi.mock("../components/BackupsHeatmapCard", () => ({ BackupsHeatmapCard: () => null }));
vi.mock("../components/RecentFailuresCard", () => ({ RecentFailuresCard: () => null }));
vi.mock("../components/StorageByConnectionChart", () => ({ StorageByConnectionChart: () => null }));
vi.mock("../components/ConnectionsHealthCard", () => ({ ConnectionsHealthCard: () => null }));

describe("Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseDashboard.mockReturnValue({
      recentRestores: [],
      isLoading: false,
      errors: [],
    });
    mockUseDailyAnalytics.mockReturnValue({ data: undefined, isLoading: false });
    mockUseRecentFailures.mockReturnValue({ data: [] });
  });

  it("shows an error alert instead of the onboarding banner when connections fail to load", () => {
    mockUseConnectionStats.mockReturnValue({
      data: [],
      isLoading: false,
      error: new Error("Connections API down"),
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Connections API down");
    expect(screen.queryByRole("link", { name: /conexi/i })).not.toBeInTheDocument();
  });
});
