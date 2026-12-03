import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RestoreForm } from "../RestoreForm";

function renderForm(backupInfo: React.ComponentProps<typeof RestoreForm>["backupInfo"]) {
  return render(
    <MemoryRouter>
      <RestoreForm
        sourceBackupId="job-1"
        dbType="postgres"
        backupInfo={backupInfo}
        onDryRun={vi.fn()}
        onRestore={vi.fn()}
        isLoading={false}
        connections={[]}
        connectionsLoading={false}
        sourceConnections={[]}
      />
    </MemoryRouter>,
  );
}

describe("RestoreForm selected backup", () => {
  it("names the connection the backup came from", () => {
    renderForm({ connectionName: "orders-db", environment: "prod" });

    expect(screen.getByText("orders-db")).toBeInTheDocument();
  });

  it("says the connection was deleted when the API returns no name for it", () => {
    renderForm({ connectionName: null, environment: "prod" });

    expect(screen.getByText("Conexión eliminada")).toBeInTheDocument();
    expect(screen.queryByText("Backup")).not.toBeInTheDocument();
  });

  it("keeps the generic label while the backup details are not loaded", () => {
    renderForm(undefined);

    expect(screen.getByText("Backup")).toBeInTheDocument();
  });
});

describe("RestoreForm target validity", () => {
  it("disables simulating once the picked target is incompatible with the dump engine", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView ??= () => {};

    const pg = {
      id: "pg-1",
      name: "Orders PG",
      slug: "orders-pg",
      environment: "dev",
      dbType: "postgres" as const,
      host: "localhost",
      port: 5432,
      database: "orders",
      isActive: true,
    };
    const props = {
      sourceBackupId: "job-1",
      onDryRun: vi.fn(),
      onRestore: vi.fn(),
      isLoading: false,
      connections: [pg],
      connectionsLoading: false,
      sourceConnections: [],
    };
    const view = render(
      <MemoryRouter>
        <RestoreForm {...props} dbType="postgres" />
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByText("Orders PG"));
    expect(screen.getByRole("button", { name: "Iniciar simulación previa" })).toBeEnabled();

    view.rerender(
      <MemoryRouter>
        <RestoreForm {...props} dbType="mysql" />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Iniciar simulación previa" })).toBeDisabled();
  });
});
