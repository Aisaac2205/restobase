import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import StorageForm from "../components/StorageForm";
import { STORAGE_COLORS } from "../lib/storage-types";
import type { StorageConnection } from "../types";

const saved: StorageConnection = {
  id: "st-1",
  name: "Prod S3",
  slug: "prod-s3",
  storageType: "s3",
  color: "#8b5cf6", // the API stores colours lowercased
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

function setup({ usedColors, connection }: { usedColors?: string[]; connection?: StorageConnection } = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const testRaw = vi.fn().mockResolvedValue({ success: true, latencyMs: 42 });
  render(
    <StorageForm
      connection={connection}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      isLoading={false}
      testRaw={testRaw}
      usedColors={usedColors}
    />,
  );
  return { onSubmit, testRaw, user: userEvent.setup() };
}

describe("StorageForm", () => {
  beforeEach(() => i18n.changeLanguage("es"));
  afterEach(cleanup);

  it("builds an S3 dto from trimmed object fields and the first free colour", async () => {
    // Used colours come back lowercased from the API; they must still count as taken.
    const { onSubmit, user } = setup({ usedColors: [STORAGE_COLORS[0].toLowerCase()] });

    await user.type(screen.getByLabelText("Nombre"), "  Prod S3  ");
    await user.type(screen.getByLabelText("Endpoint"), "https://s3.amazonaws.com");
    await user.type(screen.getByLabelText("Bucket"), "orders-dumps");
    await user.type(screen.getByLabelText("Access key"), "AKIA123");
    await user.type(screen.getByLabelText("Secret key"), "secret-value");
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Prod S3",
      storageType: "s3",
      color: STORAGE_COLORS[1], // first colour not already in use
      isDefault: false,
      endpoint: "https://s3.amazonaws.com",
      region: undefined,
      bucket: "orders-dumps",
      forcePathStyle: false,
      accessKey: "AKIA123",
      secretKey: "secret-value",
    });
  });

  it("blocks submission and shows an error when a required field is missing", async () => {
    const { onSubmit, user } = setup();

    await user.type(screen.getByLabelText("Nombre"), "Incomplete");
    await user.type(screen.getByLabelText("Endpoint"), "https://s3.amazonaws.com");
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("El bucket es obligatorio")).toBeInTheDocument();
  });

  it("builds a local dto from one to three paths, marked as the default", async () => {
    const { onSubmit, user } = setup();

    await user.type(screen.getByLabelText("Nombre"), "NAS");
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.type(screen.getByPlaceholderText("/ruta/absoluta/al/destino"), "/mnt/a");
    await user.click(screen.getByRole("button", { name: "Añadir ruta" }));
    await user.type(screen.getAllByPlaceholderText("/ruta/absoluta/al/destino")[1], "/mnt/b");
    await user.click(screen.getByLabelText("Usar como conexión predeterminada (reemplaza a la actual)"));
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "NAS",
      storageType: "local",
      color: STORAGE_COLORS[0],
      isDefault: true,
      localPaths: ["/mnt/a", "/mnt/b"],
    });
  });

  it("edits with the type locked, no unsaved probe, and blank secrets kept", async () => {
    const { onSubmit, user } = setup({ connection: saved });

    expect(screen.getByText("Editar conexión de almacenamiento")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Local" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Probar" })).not.toBeInTheDocument();
    // The stored lowercase colour still selects its palette swatch.
    expect(screen.getByRole("button", { name: "Color #8B5CF6" })).toHaveAttribute("aria-pressed", "true");

    const name = screen.getByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Prod S3 v2");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Prod S3 v2",
      color: "#8b5cf6",
      isDefault: false,
      endpoint: "https://s3.amazonaws.com",
      region: "us-east-1",
      bucket: "orders-dumps",
      forcePathStyle: false,
      accessKey: undefined, // blank: the API keeps the stored secret
      secretKey: undefined,
    });
  });

  it("sends a secret only when one is typed while editing", async () => {
    const { onSubmit, user } = setup({ connection: saved });

    await user.type(screen.getByLabelText("Secret key"), "rotated-secret");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ secretKey: "rotated-secret", accessKey: undefined }),
    );
  });

  it("probes the typed values without saving, and drops the result once they change", async () => {
    const { onSubmit, testRaw, user } = setup();

    await user.type(screen.getByLabelText("Nombre"), "NAS");
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.type(screen.getByPlaceholderText("/ruta/absoluta/al/destino"), "/mnt/a");
    await user.click(screen.getByRole("button", { name: "Probar" }));

    expect(testRaw).toHaveBeenCalledWith(
      expect.objectContaining({ storageType: "local", localPaths: ["/mnt/a"] }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText("Conectado, 42ms")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Nombre"), "2");
    expect(screen.queryByText("Conectado, 42ms")).not.toBeInTheDocument();
  });
});
