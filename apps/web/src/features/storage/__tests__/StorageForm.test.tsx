import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import StorageForm from "../components/StorageForm";
import { STORAGE_COLORS } from "../lib/storage-types";

function setup(usedColors?: string[]) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const testRaw = vi.fn().mockResolvedValue({ success: true, latencyMs: 42 });
  render(
    <StorageForm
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
    const { onSubmit, user } = setup([STORAGE_COLORS[0]]);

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

  it("builds a local dto from one to three paths", async () => {
    const { onSubmit, user } = setup();

    await user.type(screen.getByLabelText("Nombre"), "NAS");
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.type(screen.getByPlaceholderText("/ruta/absoluta/al/destino"), "/mnt/a");
    await user.click(screen.getByRole("button", { name: "Añadir ruta" }));
    await user.type(screen.getAllByPlaceholderText("/ruta/absoluta/al/destino")[1], "/mnt/b");
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "NAS",
      storageType: "local",
      color: STORAGE_COLORS[0],
      localPaths: ["/mnt/a", "/mnt/b"],
    });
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
