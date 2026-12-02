import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RetentionPage from "../RetentionPage";

const baseState = {
  rows: [] as unknown[],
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
  nextSweepAt: null as string | null,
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
      totalCandidates: 3,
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
          reason: "exceeds_max_age",
          jobId: null,
          isProtected: false,
        },
      ],
    },
  ],
  totalCount: 3,
  totalMb: 15,
};

const dailyRow = (days: string, keepForever = false) => ({
  category: "daily",
  keepForever,
  days,
});
const weeklyRow = (days: string, keepForever = false) => ({
  category: "weekly",
  keepForever,
  days,
});

// Radix Select needs these pointer APIs, which jsdom lacks.
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

async function choose(option: string) {
  await userEvent.click(screen.getByRole("combobox"));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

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

  it("tells at what local time the saved policy cleans up on its own", () => {
    const nextSweepAt = "2026-12-03T03:00:00.000Z";
    hookState = { ...baseState, nextSweepAt };
    const localTime = new Date(nextSweepAt).toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit",
    });

    render(makePage());

    expect(
      screen.getByText(`Política guardada. Se aplica sola cada día a las ${localTime}.`),
    ).toBeInTheDocument();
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

  it("lists the deletable candidates and counts them as the summary does", () => {
    hookState = { ...baseState, ...withCandidates, canRun: true };

    render(makePage());

    expect(screen.getByText("a.dump")).toBeInTheDocument();
    expect(screen.getByText("b.dump")).toBeInTheDocument();
    // The count on the toggle is the deletable total, the same the summary announces.
    expect(screen.getByRole("heading", { name: "Se eliminarán (3)" })).toBeInTheDocument();
    expect(screen.getByText(/3 respaldos/)).toHaveTextContent("15.00 MB");
    // Secondary, muted line below the primary figure.
    expect(screen.getByText("1 respaldo protegido")).toHaveClass("text-muted-foreground");
    // The reason sits in the muted metadata line of each candidate.
    expect(screen.getAllByText(/Supera antigüedad máxima/, { selector: "p" })).toHaveLength(2);
  });

  it("shows the first 10 candidates and expands to all inline, noting what the server capped", async () => {
    const candidates = Array.from({ length: 12 }, (_, i) => ({
      fileKey: `orders/daily/d${String(i).padStart(2, "0")}.dump`,
      sizeBytes: 1024 * 1024,
      lastModified: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
      category: "daily",
      reason: "exceeds_max_age",
      jobId: null,
      isProtected: false,
    }));
    hookState = {
      ...baseState,
      prunable: [{ category: "daily", count: 15, totalSizeMb: 15 }],
      preview: [
        { category: "daily", count: 15, totalSizeMb: 15, protectedCount: 0, totalCandidates: 15, candidates },
      ],
      totalCount: 15,
      totalMb: 15,
      canRun: true,
    };

    render(makePage());
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByText("y 3 más")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mostrar los 12" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByText("y 3 más")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mostrar menos" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
  });

  describe("retention rule select", () => {
    it("shows the preset as one summary line and keeps the per-category rows hidden", () => {
      hookState = { ...baseState, activePreset: "30", rows: [dailyRow("30"), weeklyRow("30")] };

      render(makePage());

      expect(screen.getByRole("combobox")).toHaveTextContent("30 días");
      expect(screen.getByText("Todas las categorías: 30 días")).toBeInTheDocument();
      expect(screen.queryByLabelText("Diarios")).not.toBeInTheDocument();
    });

    it("opens a saved policy with mixed values as Personalizado, with its rows visible", () => {
      hookState = { ...baseState, activePreset: "custom", rows: [dailyRow("7"), weeklyRow("30")] };

      render(makePage());

      expect(screen.getByRole("combobox")).toHaveTextContent("Personalizado");
      expect(screen.getByDisplayValue("7")).toBeInTheDocument();
      expect(screen.getByDisplayValue("30")).toBeInTheDocument();
    });

    it("names the no-limit checkbox per row, explains it, and disables (not hides) the days input", () => {
      hookState = {
        ...baseState,
        activePreset: "custom",
        rows: [dailyRow("7", true), weeklyRow("30")],
      };

      render(makePage());

      expect(screen.getByRole("checkbox", { name: "Sin límite para Diarios" })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Sin límite para Semanales" })).not.toBeChecked();
      expect(screen.getByDisplayValue("7")).toBeDisabled();
      expect(screen.getByDisplayValue("30")).toBeEnabled();
      expect(
        screen.getByText("Sin límite: no se eliminan respaldos de esta categoría."),
      ).toBeInTheDocument();
    });

    it("reveals the rows on Personalizado and applies a preset to every row when chosen again", async () => {
      const applyPreset = vi.fn();
      hookState = {
        ...baseState,
        activePreset: "30",
        rows: [dailyRow("30"), weeklyRow("30")],
        applyPreset,
      };
      render(makePage());

      await choose("Personalizado");
      expect(screen.getAllByDisplayValue("30")).toHaveLength(2);
      expect(applyPreset).not.toHaveBeenCalled();

      await choose("7 días");
      expect(applyPreset).toHaveBeenCalledWith("7");
      expect(screen.queryByDisplayValue("30")).not.toBeInTheDocument();
    });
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
