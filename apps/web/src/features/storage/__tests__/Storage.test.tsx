import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import Storage from "../index";
import * as hooks from "../hooks/useStorage";
import type { StorageConnection } from "../types";

vi.mock("../hooks/useStorage", () => ({
  useStorageConnections: vi.fn(),
  useCreateStorageConnection: vi.fn(),
}));

/** A mutation hook that exists but is never exercised by the list tests. */
function idleMutation<T>(): T {
  return { mutateAsync: vi.fn(), reset: vi.fn(), error: null } as unknown as T;
}

const s3: StorageConnection = {
  id: "st-1",
  name: "Prod S3",
  slug: "prod-s3",
  storageType: "s3",
  color: "#8B5CF6",
  isDefault: false,
  isActive: true,
  endpoint: "https://s3.amazonaws.com",
  region: "us-east-1",
  bucket: "orders-dumps",
  forcePathStyle: false,
  localPaths: null,
  createdAt: "2026-08-01T10:00:00Z",
  updatedAt: "2026-08-01T10:00:00Z",
};

const local: StorageConnection = {
  id: "st-2",
  name: "On-Prem NAS",
  slug: "on-prem-nas",
  storageType: "local",
  color: "#84CC16",
  isDefault: true,
  isActive: true,
  endpoint: null,
  region: null,
  bucket: null,
  forcePathStyle: false,
  localPaths: ["/mnt/a", "/mnt/b"],
  createdAt: "2026-08-01T10:00:00Z",
  updatedAt: "2026-08-01T10:00:00Z",
};

function mockQuery(value: Partial<ReturnType<typeof hooks.useStorageConnections>>) {
  vi.mocked(hooks.useStorageConnections).mockReturnValue(
    { data: [], isLoading: false, error: null, ...value } as unknown as ReturnType<
      typeof hooks.useStorageConnections
    >,
  );
}

describe("Storage page", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("es");
    vi.mocked(hooks.useCreateStorageConnection).mockReturnValue(
      idleMutation<ReturnType<typeof hooks.useCreateStorageConnection>>(),
    );
  });
  afterEach(cleanup);

  it("lists each connection with its type, destination and colour swatch", () => {
    mockQuery({ data: [s3, local] });
    render(<Storage />);

    expect(screen.getByText("Prod S3")).toBeInTheDocument();
    expect(screen.getByText("On-Prem NAS")).toBeInTheDocument();
    expect(screen.getByText("Amazon S3")).toBeInTheDocument();
    expect(screen.getByText("Local")).toBeInTheDocument();
    // Object storage shows its bucket; a local one shows its path count.
    expect(screen.getByText("orders-dumps")).toBeInTheDocument();
    expect(screen.getByText("2 rutas")).toBeInTheDocument();
    // The default is flagged, and every row carries a colour swatch.
    expect(screen.getByText("Predeterminada")).toBeInTheDocument();
    const swatch = screen.getByRole("img", { name: "Color de Prod S3" });
    expect(swatch).toBeInTheDocument();
    expect(swatch.style.backgroundColor).not.toBe("");
  });

  it("shows an empty state when there are no connections", () => {
    mockQuery({ data: [] });
    render(<Storage />);
    expect(screen.getByText("No hay conexiones de almacenamiento")).toBeInTheDocument();
  });

  it("surfaces a load error", () => {
    mockQuery({ data: [], error: new Error("boom") });
    render(<Storage />);
    expect(
      screen.getByText("Error al cargar las conexiones de almacenamiento: boom"),
    ).toBeInTheDocument();
  });
});
