import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RetentionPage from "../RetentionPage";

const baseState = {
  rows: [],
  activePreset: "30",
  applyPreset: vi.fn(),
  updateRow: vi.fn(),
  handleSave: vi.fn(),
  handleRunCleanup: vi.fn(),
  isDirty: false,
  hasSavedPolicy: true,
  preview: [] as unknown[],
  prunable: [] as unknown[],
  totalCount: 0,
  totalMb: 0,
  previewLoading: false,
  previewError: false,
  previewInvalid: false,
  previewSettled: true,
  refetchPreview: vi.fn(),
  canRun: false,
  isSaving: false,
  isRunning: false,
  runProgress: null as unknown,
  lastRun: null as unknown,
  dismissRun: vi.fn(),
  confirmOpen: false,
  setConfirmOpen: vi.fn(),
  validationError: null,
  isLoading: false,
};
let hookState = { ...baseState };

vi.mock("../hooks/useConnectionRetention", () => ({
  useConnectionRetention: () => hookState,
}));
vi.mock("@/features/connections/hooks/useConnections", () => ({
  useConnections: () => ({ data: [{ id: "c1", name: "Orders DB", slug: "orders" }] }),
}));

const withCandidates = {
  prunable: [{ category: "daily", count: 2, totalSizeMb: 10 }],
  preview: [
    {
      category: "daily",
      count: 2,
      totalSizeMb: 10,
      protectedCount: 1,
      candidates: [
        {
          fileKey: "orders/daily/a.dump",
          sizeBytes: 5 * 1024 * 1024,
          lastModified: "2026-01-01T00:00:00Z",
          category: "daily",
          reason: "exceeds_max_age",
          jobId: null,
          isProtected: false,
        },
        {
          fileKey: "orders/daily/b.dump",
          sizeBytes: 5 * 1024 * 1024,
          lastModified: "2026-02-01T00:00:00Z",
          category: "daily",
          reason: "protected_floor",
          jobId: null,
          isProtected: true,
        },
      ],
    },
  ],
  totalCount: 2,
  totalMb: 10,
};

const makePage = () => (
  <MemoryRouter initialEntries={["/cleanup/retention/orders"]}>
    <Routes>
      <Route path="/cleanup/retention/:slug" element={<RetentionPage />} />
    </Routes>
  </MemoryRouter>
);

describe("RetentionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookState = { ...baseState };
  });

  it("names the connection and links back to the cleanup screen", () => {
    render(makePage());

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Orders DB");
    expect(screen.getByRole("link", { name: "Volver a limpieza" })).toHaveAttribute(
      "href",
      "/cleanup",
    );
  });

  it("does not claim there is nothing to clean nor offer the run while the preview loads", () => {
    hookState = { ...baseState, previewLoading: true, previewSettled: false };

    render(makePage());

    expect(screen.getByTestId("retention-preview-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(/Nada por eliminar/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ejecutar depuración/ })).not.toBeInTheDocument();
  });

  it("shows the preview error with a retry instead of the empty message", async () => {
    const refetchPreview = vi.fn();
    hookState = { ...baseState, previewError: true, previewSettled: false, refetchPreview };

    render(makePage());

    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo calcular el impacto.");
    expect(screen.queryByText(/Nada por eliminar/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetchPreview).toHaveBeenCalled();
  });

  it("says there is nothing to clean only once the preview settled empty", () => {
    render(makePage());

    expect(screen.getByText(/Nada por eliminar/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ejecutar depuración/ })).not.toBeInTheDocument();
  });

  it("lists the candidates and folds the protected count into the summary", () => {
    hookState = { ...baseState, ...withCandidates, canRun: true };

    render(makePage());

    expect(screen.getByText("a.dump")).toBeInTheDocument();
    expect(screen.getByText("b.dump")).toBeInTheDocument();
    expect(screen.getByText(/2 respaldos/)).toHaveTextContent("1 respaldo protegido");
  });

  it("confirms the run in one single dialog", async () => {
    const setConfirmOpen = vi.fn();
    hookState = { ...baseState, ...withCandidates, canRun: true, setConfirmOpen };
    const { rerender } = render(makePage());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Ejecutar depuración/ }));
    expect(setConfirmOpen).toHaveBeenCalledWith(true);

    hookState = { ...hookState, confirmOpen: true };
    rerender(makePage());

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("asks to save before running an unsaved configuration", () => {
    hookState = { ...baseState, ...withCandidates, isDirty: true, canRun: false };

    render(makePage());

    expect(screen.getByText(/Guarda la política para ejecutar/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ejecutar depuración/ })).not.toBeInTheDocument();
  });

  it("shows the progress of a run in progress", () => {
    hookState = {
      ...baseState,
      ...withCandidates,
      isRunning: true,
      runProgress: { processed: 2, total: 5, percent: 40 },
    };

    render(makePage());

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "2 de 5 respaldos eliminados",
    );
    expect(screen.getByText("2 de 5 respaldos eliminados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Depurando/ })).toBeDisabled();
  });

  it("shows the outcome of a finished run until it is dismissed", async () => {
    const dismissRun = vi.fn();
    hookState = {
      ...baseState,
      dismissRun,
      lastRun: {
        jobId: "j",
        state: "completed",
        result: [{ category: "daily", deleted: 3, freedMb: 6, errors: 0 }],
      },
    };

    render(makePage());

    expect(screen.getByRole("status")).toHaveTextContent("3 respaldos eliminados, 6.00 MB liberados");
    await userEvent.click(screen.getByRole("button", { name: "Descartar resultado" }));
    expect(dismissRun).toHaveBeenCalled();
  });
});
