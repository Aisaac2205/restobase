import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BackupHistorySummary } from "../types";
import { useDumpsSummary } from "./useDumpsSummary";

const mockGetHistorySummary = vi.fn();

vi.mock("../api/dumps-api", () => ({
  dumpsApi: {
    getHistorySummary: (...args: unknown[]) => mockGetHistorySummary(...args),
  },
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

describe("useDumpsSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches summary without filters when all filters are empty", async () => {
    const summary: BackupHistorySummary = {
      total: 42,
      totalSizeMb: 1024,
      lastBackupAt: "2026-12-01T02:00:00.000Z",
      topConnection: { id: "conn-1", name: "Orders DB", count: 20 },
    };
    mockGetHistorySummary.mockResolvedValueOnce(summary);

    const { result } = renderHook(() => useDumpsSummary({}), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockGetHistorySummary).toHaveBeenCalledWith(undefined);
    expect(result.current.data).toEqual(summary);
  });

  it("passes active filters and keeps previous data while refetching", async () => {
    const first: BackupHistorySummary = {
      total: 10,
      totalSizeMb: 200,
      lastBackupAt: "2026-12-01T02:00:00.000Z",
      topConnection: { id: "conn-1", name: "Orders DB", count: 10 },
    };
    let resolveSecond!: (value: BackupHistorySummary) => void;
    const secondPromise = new Promise<BackupHistorySummary>((resolve) => {
      resolveSecond = resolve;
    });

    mockGetHistorySummary
      .mockResolvedValueOnce(first)
      .mockReturnValueOnce(secondPromise);

    const { result, rerender } = renderHook(
      ({ filters }) => useDumpsSummary(filters),
      {
        initialProps: { filters: { environment: "prod" } as { environment?: string; status?: "failed" } },
        wrapper: createWrapper(),
      },
    );

    await waitFor(() => {
      expect(result.current.data).toEqual(first);
    });

    rerender({ filters: { environment: "prod", status: "failed" } });

    await waitFor(() => {
      expect(result.current.isPlaceholderData).toBe(true);
    });
    expect(result.current.data).toEqual(first);

    const second: BackupHistorySummary = {
      total: 3,
      totalSizeMb: 0,
      lastBackupAt: null,
      topConnection: null,
    };
    resolveSecond(second);

    await waitFor(() => {
      expect(result.current.isPlaceholderData).toBe(false);
    });
    expect(result.current.data).toEqual(second);
    expect(mockGetHistorySummary).toHaveBeenLastCalledWith({
      environment: "prod",
      status: "failed",
    });
  });
});
