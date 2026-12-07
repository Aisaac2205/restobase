import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import Storage from "../index";
import * as hooks from "../hooks/useStorage";
import type { StorageConnection } from "../types";

vi.mock("../hooks/useStorage", () => ({
  useStorageConnections: vi.fn(),
  useCreateStorageConnection: vi.fn(),
  useUpdateStorageConnection: vi.fn(),
  useDeleteStorageConnection: vi.fn(),
  useTestStorageConnection: vi.fn(),
  useTestRawStorageConnection: vi.fn(),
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
    vi.mocked(hooks.useUpdateStorageConnection).mockReturnValue(
      idleMutation<ReturnType<typeof hooks.useUpdateStorageConnection>>(),
    );
    vi.mocked(hooks.useDeleteStorageConnection).mockReturnValue(
      idleMutation<ReturnType<typeof hooks.useDeleteStorageConnection>>(),
    );
    vi.mocked(hooks.useTestStorageConnection).mockReturnValue(
      idleMutation<ReturnType<typeof hooks.useTestStorageConnection>>(),
    );
    vi.mocked(hooks.useTestRawStorageConnection).mockReturnValue(
      idleMutation<ReturnType<typeof hooks.useTestRawStorageConnection>>(),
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

  it("probes a saved connection from its row and shows the per-path result", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      success: true,
      paths: [
        { index: 0, success: true },
        { index: 1, success: true },
      ],
    });
    vi.mocked(hooks.useTestStorageConnection).mockReturnValue({
      mutateAsync,
    } as unknown as ReturnType<typeof hooks.useTestStorageConnection>);
    mockQuery({ data: [local] });
    render(<Storage />);

    await userEvent.click(screen.getByRole("button", { name: "Probar conexión" }));

    expect(mutateAsync).toHaveBeenCalledWith("st-2");
    // Shown under the name in the table and in a card's footer; CSS picks one.
    expect((await screen.findAllByText("Conectado (2 rutas correctas)")).length).toBeGreaterThan(0);
  });

  it("shows why a row probe could not run", async () => {
    vi.mocked(hooks.useTestStorageConnection).mockReturnValue({
      mutateAsync: vi.fn().mockRejectedValue(new Error("network")),
    } as unknown as ReturnType<typeof hooks.useTestStorageConnection>);
    mockQuery({ data: [s3] });
    render(<Storage />);

    await userEvent.click(screen.getByRole("button", { name: "Probar conexión" }));

    expect(
      (await screen.findAllByText("Error: No se pudo ejecutar la prueba. Inténtalo de nuevo.")).length,
    ).toBeGreaterThan(0);
  });

  it("edits a connection from its row menu and saves it by id", async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue(s3);
    vi.mocked(hooks.useUpdateStorageConnection).mockReturnValue({
      mutateAsync,
      error: null,
    } as unknown as ReturnType<typeof hooks.useUpdateStorageConnection>);
    mockQuery({ data: [s3] });
    render(<Storage />);

    await user.click(screen.getAllByRole("button", { name: "Acciones de Prod S3" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));

    expect(screen.getByText("Editar conexión de almacenamiento")).toBeInTheDocument();
    expect(screen.getByLabelText("Bucket")).toHaveValue("orders-dumps");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(mutateAsync).toHaveBeenCalledWith({
      id: "st-1",
      dto: expect.objectContaining({ name: "Prod S3", bucket: "orders-dumps", secretKey: undefined }),
    });
    // Saved: the form closes.
    await vi.waitFor(() =>
      expect(screen.queryByText("Editar conexión de almacenamiento")).not.toBeInTheDocument(),
    );
  });

  function mockDelete(mutateAsync: ReturnType<typeof vi.fn>) {
    vi.mocked(hooks.useDeleteStorageConnection).mockReturnValue({
      mutateAsync,
      reset: vi.fn(),
      error: null,
    } as unknown as ReturnType<typeof hooks.useDeleteStorageConnection>);
  }

  async function openDelete(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getAllByRole("button", { name: `Acciones de ${name}` })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
  }

  it("deletes a non-default connection after a plain confirmation", async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    mockDelete(mutateAsync);
    mockQuery({ data: [s3, local] });
    render(<Storage />);

    await openDelete(user, "Prod S3");
    await user.click(await screen.findByRole("button", { name: "Eliminar" }));

    expect(mutateAsync).toHaveBeenCalledWith({ id: "st-1" });
  });

  it("asks for the exact name before deleting the default, and shows a refusal", async () => {
    const user = userEvent.setup();
    const refusal = Object.assign(new Error("forbidden"), {
      isAxiosError: true,
      response: { data: { error: { message: "Nombre incorrecto" } } },
    });
    const mutateAsync = vi.fn().mockRejectedValueOnce(refusal).mockResolvedValueOnce(undefined);
    mockDelete(mutateAsync);
    mockQuery({ data: [s3, local] });
    render(<Storage />);

    await openDelete(user, "On-Prem NAS");
    const confirm = await screen.findByRole("button", { name: "Eliminar" });
    const input = screen.getByLabelText("Escribe On-Prem NAS para confirmar");
    await user.type(input, "on-prem nas");
    expect(confirm).toBeDisabled(); // case is not forgiven

    await user.clear(input);
    await user.type(input, "On-Prem NAS");
    await user.click(confirm);
    expect(mutateAsync).toHaveBeenCalledWith({ id: "st-2", confirmName: "On-Prem NAS" });
    // Refused: the dialog stays open and says why.
    expect(await screen.findByText("Nombre incorrecto")).toBeInTheDocument();

    await user.click(confirm);
    await vi.waitFor(() =>
      expect(screen.queryByText("Eliminar la conexión predeterminada")).not.toBeInTheDocument(),
    );
  });

  it("filters the list by name or bucket", async () => {
    const user = userEvent.setup();
    mockQuery({ data: [s3, local] });
    render(<Storage />);

    await user.type(screen.getByPlaceholderText("Buscar por nombre o bucket..."), "orders");

    await vi.waitFor(() => expect(screen.queryByText("On-Prem NAS")).not.toBeInTheDocument());
    expect(screen.getByText("Prod S3")).toBeInTheDocument();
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
