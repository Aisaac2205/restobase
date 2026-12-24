import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { connectionRetentionApi } from "../../api/connection-retention-api";
import { useConnectionRetention } from "../useConnectionRetention";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../../api/connection-retention-api", () => ({
  connectionRetentionApi: {
    getPolicies: vi.fn(),
    updatePolicies: vi.fn(),
    getPreview: vi.fn(),
    startRun: vi.fn(),
    getRunStatus: vi.fn(),
  },
}));

const api = vi.mocked(connectionRetentionApi);

const dailyPreview = [
  { category: "daily", count: 2, totalSizeMb: 10, protectedCount: 1, candidates: [] },
];

/** Minimal stand-in for the browser EventSource, driven by the tests. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }

  emit(data: unknown): void {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(data) }));
  }

  fail(): void {
    this.onerror?.(new Event("error"));
  }
}

function setup(entry = "/cleanup/retention/orders") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
  const hook = renderHook(() => useConnectionRetention("orders"), { wrapper });
  return { ...hook, invalidate };
}

const invalidatedKeys = (spy: ReturnType<typeof vi.spyOn>) =>
  spy.mock.calls.map((c: unknown[]) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));

describe("useConnectionRetention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
    api.getPolicies.mockResolvedValue([{ category: "daily", retentionDays: 30 }] as never);
    api.getPreview.mockResolvedValue(dailyPreview as never);
  });

  it("previews the configuration on screen, not only the saved one", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));

    act(() => result.current.applyPreset("7"));

    await waitFor(() => {
      const last = api.getPreview.mock.calls.at(-1)!;
      expect(last[0]).toBe("orders");
      expect(last[1]).toContainEqual({ category: "daily", retentionDays: 7 });
    });
  });

  it("is not settled (no run button) while the preview of an edited configuration is pending", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));

    act(() => result.current.applyPreset("14"));

    expect(result.current.previewSettled).toBe(false);
    expect(result.current.previewLoading).toBe(true);
  });

  it("exposes a preview error instead of an empty result", async () => {
    api.getPreview.mockRejectedValue(new Error("boom"));
    const { result } = setup();

    await waitFor(() => expect(result.current.previewError).toBe(true));

    expect(result.current.previewSettled).toBe(false);
    expect(result.current.previewLoading).toBe(false);
  });

  it("keeps the run disabled while the edited policy is not saved", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));
    expect(result.current.canRun).toBe(true);

    act(() => result.current.applyPreset("7"));
    await waitFor(() => expect(result.current.previewSettled).toBe(true));

    expect(result.current.isDirty).toBe(true);
    expect(result.current.canRun).toBe(false);
  });

  it("follows a started run: the job id goes to the URL and the stream drives the progress", async () => {
    api.startRun.mockResolvedValue({ jobId: "retention-run-orders" });
    api.getRunStatus.mockResolvedValue({ jobId: "retention-run-orders", state: "active" });
    const { result, invalidate } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));

    await act(() => result.current.handleRunCleanup());

    await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
    const source = FakeEventSource.instances[0];
    expect(source.url).toContain("/maintenance/retention/orders/run/retention-run-orders/stream");
    expect(result.current.isRunning).toBe(true);

    act(() => source.emit({ type: "progress", payload: { percent: 40, processed: 2, total: 5 } }));
    expect(result.current.runProgress).toEqual({ percent: 40, processed: 2, total: 5 });

    // The terminal event only triggers a re-read: the status endpoint is the truth.
    api.getRunStatus.mockResolvedValue({
      jobId: "retention-run-orders",
      state: "completed",
      result: [{ category: "daily", deleted: 5, freedMb: 10, errors: 0 }],
    } as never);
    invalidate.mockClear();
    act(() => source.emit({ type: "completed", payload: { jobId: "retention-run-orders" } }));

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(source.closed).toBe(true);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.lastRun?.state).toBe("completed");
    const keys = invalidatedKeys(invalidate);
    expect(keys).toContain(JSON.stringify(["storage-overview"]));
    expect(keys).toContain(JSON.stringify(["dumps"]));
  });

  it("recovers a run in progress after a reload from the job id in the URL", async () => {
    api.getRunStatus.mockResolvedValue({ jobId: "retention-run-orders", state: "active" });

    const { result } = setup("/cleanup/retention/orders?job=retention-run-orders");

    await waitFor(() => expect(result.current.isRunning).toBe(true));
    await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
    expect(api.getRunStatus).toHaveBeenCalledWith("orders", "retention-run-orders");
  });

  it("shows the outcome of a run that already ended, without announcing it again", async () => {
    api.getRunStatus.mockResolvedValue({
      jobId: "retention-run-orders",
      state: "completed",
      result: [{ category: "daily", deleted: 3, freedMb: 6, errors: 0 }],
    } as never);

    const { result } = setup("/cleanup/retention/orders?job=retention-run-orders");

    await waitFor(() => expect(result.current.lastRun?.state).toBe("completed"));
    expect(result.current.isRunning).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("reports the failure of the job and refreshes the caches", async () => {
    api.startRun.mockResolvedValue({ jobId: "retention-run-orders" });
    api.getRunStatus.mockResolvedValue({
      jobId: "retention-run-orders",
      state: "failed",
      error: "R2 unreachable",
    });
    const { result, invalidate } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));
    invalidate.mockClear();

    await act(() => result.current.handleRunCleanup());

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(vi.mocked(toast.error).mock.calls[0][1]).toEqual({ description: "R2 unreachable" });
    expect(invalidatedKeys(invalidate)).toContain(JSON.stringify(["storage-overview"]));
  });

  it("falls back to reading the status when the stream breaks", async () => {
    api.getRunStatus.mockResolvedValue({ jobId: "retention-run-orders", state: "active" });
    const { result } = setup("/cleanup/retention/orders?job=retention-run-orders");
    await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
    const calls = api.getRunStatus.mock.calls.length;

    api.getRunStatus.mockResolvedValue({
      jobId: "retention-run-orders",
      state: "completed",
      result: [],
    });
    act(() => FakeEventSource.instances[0].fail());

    await waitFor(() => expect(result.current.lastRun?.state).toBe("completed"), {
      timeout: 5000,
    });
    expect(api.getRunStatus.mock.calls.length).toBeGreaterThan(calls);
    // No reconnect loop: the broken stream is not reopened.
    expect(FakeEventSource.instances).toHaveLength(1);
  }, 10_000);

  it("refreshes the caches when the run request itself fails", async () => {
    api.startRun.mockRejectedValue(new Error("Gateway Timeout"));
    const { result, invalidate } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));
    invalidate.mockClear();

    await act(() => result.current.handleRunCleanup());

    expect(toast.error).toHaveBeenCalled();
    const keys = invalidatedKeys(invalidate);
    expect(keys).toContain(JSON.stringify(["storage-overview"]));
    expect(keys).toContain(JSON.stringify(["dumps"]));
    expect(result.current.isRunning).toBe(false);
  });

  it("announces completion and refreshes caches on a second run with the same deterministic job id", async () => {
    api.startRun.mockResolvedValue({ jobId: "retention-run-orders" });
    api.getRunStatus.mockResolvedValue({
      jobId: "retention-run-orders",
      state: "completed",
      result: [{ category: "daily", deleted: 2, freedMb: 4, errors: 0 }],
    } as never);
    const { result, invalidate } = setup();
    await waitFor(() => expect(result.current.previewSettled).toBe(true));

    await act(() => result.current.handleRunCleanup());
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

    vi.mocked(toast.success).mockClear();
    invalidate.mockClear();

    await act(() => result.current.handleRunCleanup());
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(invalidatedKeys(invalidate)).toContain(JSON.stringify(["storage-overview"]));
  });
});
