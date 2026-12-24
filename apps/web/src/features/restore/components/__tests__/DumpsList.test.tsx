import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import { DumpsList } from "../DumpsList";

describe("DumpsList while fetching", () => {
  afterEach(async () => {
    await i18n.changeLanguage("es");
  });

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

  it("localizes the dump option aria-label in English without hardcoded Spanish", async () => {
    await i18n.changeLanguage("en");
    render(
      <DumpsList
        dumps={[
          {
            key: "prod/app/2026-01-01.dump",
            size: 2048,
            lastModified: "2026-01-01T00:00:00Z",
            etag: "etag-1",
            connectionId: "conn-1",
            connectionSlug: "app",
            connectionName: "App DB",
            dbType: "postgres",
            category: "daily",
            timestamp: "2026-01-01",
          },
        ]}
        value={null}
        onChange={vi.fn()}
      />,
    );

    const option = screen.getByRole("option");
    expect(option.getAttribute("aria-label")).not.toContain("Volcado");
    expect(option.getAttribute("aria-label")).toContain("PostgreSQL");
  });
});

describe("DumpsList storage", () => {
  const dump = (storageConnectionId: string, storageName: string) => ({
    key: "orders-pg/daily/2026-11-01.dump",
    size: 10,
    lastModified: "2026-11-01T00:00:00Z",
    etag: "e",
    connectionId: "pg-1",
    connectionSlug: "orders-pg",
    connectionName: "Orders PG",
    dbType: "postgres" as const,
    category: "daily" as const,
    timestamp: "2026-11-01",
    storageConnectionId,
    storageName,
    storageColor: "#8b5cf6",
  });

  it("names the storage each dump is in, with its colour", () => {
    render(<DumpsList dumps={[dump("st-s3", "Prod S3")]} value={null} onChange={vi.fn()} />);

    expect(screen.getByText(/Prod S3/)).toBeInTheDocument();
    expect(screen.getByTestId("dump-storage-swatch")).toHaveStyle({
      backgroundColor: "#8b5cf6",
    });
  });

  it("tells apart the same key in two storages, selecting only the picked one", () => {
    const inS3 = dump("st-s3", "Prod S3");
    render(
      <DumpsList dumps={[dump("st-r2", "R2 (legacy)"), inS3]} value={inS3} onChange={vi.fn()} />,
    );

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute("aria-selected", "false");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
  });
});
