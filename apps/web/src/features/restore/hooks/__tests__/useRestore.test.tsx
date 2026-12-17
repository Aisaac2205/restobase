import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { useRestore } from "../useRestore";
import { restoreApi } from "../../api/restore-api";
import type { RestoreDto, RestoreJob } from "../../types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../../api/restore-api", () => ({
  restoreApi: {
    getRestore: vi.fn(),
    executeRestore: vi.fn(),
    executeDryRun: vi.fn(),
  },
}));

const dto: RestoreDto = { targetConnectionId: "conn-1", storageKey: "k", isDryRun: false };

function job(status: RestoreJob["status"], errorMessage?: string): RestoreJob {
  return { id: "job-1", status, errorMessage, createdAt: "2026-12-03" };
}

function setup() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { invalidate, ...renderHook(() => useRestore(), { wrapper }) };
}

describe("useRestore job tracking", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(restoreApi.executeRestore).mockResolvedValue({ jobId: "job-1" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("polls the job until it completes, refreshes the history and stops polling", async () => {
    vi.mocked(restoreApi.getRestore)
      .mockResolvedValueOnce(job("running"))
      .mockResolvedValue(job("completed"));
    const { result, invalidate } = setup();

    await act(() => result.current.confirmRestore(dto));
    expect(result.current.state).toBe("running");

    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(result.current.state).toBe("done");
    expect(result.current.finalStatus).toBe("completed");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["restore", "history"] });

    const calls = vi.mocked(restoreApi.getRestore).mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(vi.mocked(restoreApi.getRestore).mock.calls.length).toBe(calls);
  });

  it("reports the server error message when the job fails", async () => {
    vi.mocked(restoreApi.getRestore).mockResolvedValue(job("failed", "pg_restore exited 1"));
    const { result } = setup();

    await act(() => result.current.confirmRestore(dto));
    await act(() => vi.advanceTimersByTimeAsync(1500));

    expect(result.current.finalStatus).toBe("failed");
    expect(result.current.error).toBe("pg_restore exited 1");
  });

  it("stops polling when the hook unmounts mid-run", async () => {
    vi.mocked(restoreApi.getRestore).mockResolvedValue(job("running"));
    const { result, unmount } = setup();

    await act(() => result.current.confirmRestore(dto));
    await act(() => vi.advanceTimersByTimeAsync(1500));
    unmount();

    const calls = vi.mocked(restoreApi.getRestore).mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.mocked(restoreApi.getRestore).mock.calls.length).toBe(calls);
  });

  it("extracts API error body on dry-run failure and falls back instead of showing raw Axios status on restore failure", async () => {
    const config: InternalAxiosRequestConfig = { headers: new AxiosHeaders() };
    const apiErr = new AxiosError(
      "Request failed with status code 403",
      "ERR_BAD_REQUEST",
      config,
      undefined,
      {
        status: 403,
        statusText: "Forbidden",
        headers: {},
        config,
        data: { error: { message: "Target DB is PROD" } },
      },
    );
    const proxyErr = new AxiosError(
      "Request failed with status code 502",
      "ERR_BAD_RESPONSE",
      config,
      undefined,
      {
        status: 502,
        statusText: "Bad Gateway",
        headers: {},
        config,
        data: "<html>Bad Gateway</html>",
      },
    );

    vi.mocked(restoreApi.executeDryRun).mockRejectedValueOnce(apiErr);
    vi.mocked(restoreApi.executeRestore).mockRejectedValueOnce(proxyErr);
    const { result } = setup();

    await act(() => result.current.executeDryRun({ ...dto, isDryRun: true }));
    expect(result.current.error).toBe("Target DB is PROD");

    await act(() => result.current.confirmRestore(dto));
    expect(result.current.error).not.toContain("status code 502");
  });
});
