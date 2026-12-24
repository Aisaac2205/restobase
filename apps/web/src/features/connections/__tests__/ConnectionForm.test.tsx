import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConnectionForm from "../components/ConnectionForm";
import type { StorageConnection } from "@/features/storage/types";
import type { Connection } from "../types";

const devConnection: Connection = {
  id: "conn-2",
  name: "Orders QA",
  slug: "orders-qa",
  dbType: "postgres",
  environment: "dev",
  host: "db.internal",
  port: 5432,
  database: "orders",
  username: "orders_user",
  storageConnectionId: null,
  isActive: true,
  createdAt: "2026-08-01T10:00:00Z",
  updatedAt: "2026-08-01T10:00:00Z",
};

function environmentOptions(): string[] {
  const select = screen.getByLabelText("Entorno");
  return within(select)
    .getAllByRole("option")
    .map((option) => (option as HTMLOptionElement).value);
}

describe("ConnectionForm: environment choices", () => {
  it("offers prod when creating a connection", () => {
    render(<ConnectionForm onSubmit={vi.fn()} onCancel={vi.fn()} isLoading={false} />);

    expect(environmentOptions()).toEqual(["dev", "qa", "prod"]);
  });

  // The API refuses to move a connection to PROD, so editing never offers it.
  it("does not offer prod when editing a connection", () => {
    render(
      <ConnectionForm
        connection={devConnection}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );

    expect(environmentOptions()).toEqual(["dev", "qa"]);
  });
});

describe("ConnectionForm: storage of a new connection", () => {
  const nas = { id: "st-nas", name: "NAS", color: "#06B6D4", isDefault: false } as StorageConnection;
  const label = "Almacenamiento de los respaldos";

  async function fillForm(environment: string) {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <ConnectionForm onSubmit={onSubmit} onCancel={vi.fn()} isLoading={false} storages={[nas]} />,
    );
    for (const [field, value] of [
      ["Nombre", "Orders"],
      ["Host", "db"],
      ["Puerto", "5432"],
      ["Nombre de la base de datos (ej. mydb)", "orders"],
      ["Usuario", "u"],
      ["Contraseña", "p"],
    ]) {
      await user.type(screen.getByLabelText(field), value);
    }
    await user.selectOptions(screen.getByLabelText("Entorno"), environment);
    return { user, onSubmit };
  }

  it("is offered for prod and sent when one is chosen", async () => {
    const { user, onSubmit } = await fillForm("prod");
    await user.selectOptions(screen.getByLabelText(label), "NAS");
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ environment: "prod", storageConnectionId: "st-nas" }),
    );
  });

  // The API refuses a storage on a connection that is never backed up.
  it("is dropped when the environment changes away from prod", async () => {
    const { user, onSubmit } = await fillForm("prod");
    await user.selectOptions(screen.getByLabelText(label), "NAS");
    await user.selectOptions(screen.getByLabelText("Entorno"), "qa");
    expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("storageConnectionId");
  });
});

describe("ConnectionForm: phone layout", () => {
  // Three nowrap buttons need more than a 360 px card, so below sm they stack
  // full width with the submit on top, like DialogFooter; from sm up they sit
  // in a right-aligned row. jsdom ignores CSS, so this pins the class contract.
  it("stacks the footer actions below sm and keeps the row from sm", () => {
    render(
      <ConnectionForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        isLoading={false}
        testRaw={vi.fn()}
      />,
    );

    const submit = screen.getByRole("button", { name: "Crear conexión" });
    const footer = submit.parentElement;

    expect(footer).toBe(screen.getByRole("button", { name: "Probar conexión" }).parentElement);
    expect(footer).toHaveClass(
      "flex",
      "flex-col-reverse",
      "items-stretch",
      "sm:flex-row",
      "sm:items-center",
      "sm:justify-end",
    );
  });
});

describe("ConnectionForm: engine hints and port validation", () => {
  it("hints each engine's own port and user", async () => {
    const user = userEvent.setup();
    render(<ConnectionForm onSubmit={vi.fn()} onCancel={vi.fn()} isLoading={false} />);

    expect(screen.getByLabelText("Puerto")).toHaveAttribute("placeholder", "5432");
    expect(screen.getByLabelText("Usuario")).toHaveAttribute("placeholder", "postgres");

    await user.click(screen.getByRole("button", { name: /MySQL/ }));

    expect(screen.getByLabelText("Puerto")).toHaveAttribute("placeholder", "3306");
    expect(screen.getByLabelText("Usuario")).toHaveAttribute("placeholder", "root");
  });

  it.each(["0", "70000", "1.5"])("refuses to save with port %s", async (port) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ConnectionForm onSubmit={onSubmit} onCancel={vi.fn()} isLoading={false} />);

    await user.type(screen.getByLabelText("Nombre"), "Orders");
    await user.type(screen.getByLabelText("Host"), "db.internal");
    await user.type(screen.getByLabelText("Puerto"), port);
    await user.type(screen.getByLabelText(/Nombre de la base de datos/), "orders");
    await user.type(screen.getByLabelText("Usuario"), "orders_user");
    await user.type(screen.getByLabelText("Contraseña"), "secret");
    await user.click(screen.getByRole("button", { name: "Crear conexión" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("El puerto debe ser un número entero entre 1 y 65535")).toBeInTheDocument();
  });
});
