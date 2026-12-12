import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RestoreForm } from "../RestoreForm";

// The dump picker lists dumps through TanStack Query; these tests hand the form a picked dump.
vi.mock("../../hooks/useStoredDumps", () => ({
  useStoredDumps: () => ({ data: [], isLoading: false }),
}));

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

describe("RestoreForm source storage", () => {
  it("sends the storage connection the picked dump was listed in", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView ??= () => {};

    const onDryRun = vi.fn();
    render(
      <MemoryRouter>
        <RestoreForm
          selectedStoredDump={{
            key: "orders-pg/daily/2026-11-01.dump",
            size: 10,
            lastModified: "2026-11-01T00:00:00Z",
            etag: "e",
            connectionId: "pg-1",
            connectionSlug: "orders-pg",
            connectionName: "Orders PG",
            dbType: "postgres",
            category: "daily",
            timestamp: "2026-11-01",
            storageConnectionId: "st-s3",
            storageName: "Prod S3",
            storageColor: "#8b5cf6",
          }}
          onDryRun={onDryRun}
          onRestore={vi.fn()}
          isLoading={false}
          connections={[
            {
              id: "pg-2",
              name: "Staging PG",
              slug: "staging-pg",
              environment: "dev",
              dbType: "postgres",
              host: "localhost",
              port: 5432,
              database: "orders",
              isActive: true,
            },
          ]}
          connectionsLoading={false}
          sourceConnections={[]}
        />
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Seleccionar conexión destino" }));
    await user.click(await screen.findByText("Staging PG"));
    await user.click(screen.getByRole("button", { name: "Iniciar simulación previa" }));

    expect(onDryRun).toHaveBeenCalledWith(
      expect.objectContaining({
        storageKey: "orders-pg/daily/2026-11-01.dump",
        storageConnectionId: "st-s3",
        targetConnectionId: "pg-2",
      }),
    );
  });
});
