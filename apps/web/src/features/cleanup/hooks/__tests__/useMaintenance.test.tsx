import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useDbHygienePanel } from "../useMaintenance";

const mockDbHygienePreview = vi.fn();

vi.mock("../../api/maintenance-api", () => ({
  maintenanceApi: {
    dbHygienePreview: (...args: unknown[]) => mockDbHygienePreview(...args),
    dbHygieneRun: vi.fn(),
    storageOverview: vi.fn(),
    reconcilePreview: vi.fn(),
    reconcileRun: vi.fn(),
  },
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useDbHygienePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces days input and keeps previous preview count while refetching", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolveSecond: (value: { failedCount: number }) => void = () => {};
    mockDbHygienePreview
      .mockResolvedValueOnce({ failedCount: 7 })
      .mockReturnValueOnce(
        new Promise<{ failedCount: number }>((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const { result } = renderHook(() => useDbHygienePanel(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.count).toBe(7));
    expect(mockDbHygienePreview).toHaveBeenCalledTimes(1);
    expect(mockDbHygienePreview).toHaveBeenCalledWith(30);

    // Rapid typing must not fire intermediate requests
    act(() => {
      result.current.setDays("1");
      result.current.setDays("14");
    });
    expect(mockDbHygienePreview).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(() => expect(mockDbHygienePreview).toHaveBeenCalledTimes(2));
    expect(mockDbHygienePreview).toHaveBeenLastCalledWith(14);
    // Keeps previous count instead of flashing to 0 while fetching
    expect(result.current.count).toBe(7);

    resolveSecond({ failedCount: 3 });
    await waitFor(() => expect(result.current.count).toBe(3));
  });
});
