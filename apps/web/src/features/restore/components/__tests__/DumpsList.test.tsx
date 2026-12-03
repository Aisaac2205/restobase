import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DumpsList } from "../DumpsList";

describe("DumpsList while fetching", () => {
  it("shows the loading state instead of the empty message", () => {
    render(<DumpsList dumps={[]} value={null} onChange={vi.fn()} loading />);

    expect(screen.getByRole("status")).toHaveTextContent("Cargando respaldos...");
    expect(screen.queryByText(/No hay/i)).not.toBeInTheDocument();
  });

  it("shows the empty message once loading ends with no dumps", () => {
    render(<DumpsList dumps={[]} value={null} onChange={vi.fn()} loading={false} />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("No hay respaldos para esta combinación.")).toBeInTheDocument();
  });
});
