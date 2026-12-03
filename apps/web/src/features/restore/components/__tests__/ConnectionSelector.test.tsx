import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConnectionSelector } from "../ConnectionSelector";
import type { Connection } from "../../types";

function connection(id: string, name: string, dbType: Connection["dbType"]): Connection {
  return {
    id,
    name,
    slug: id,
    environment: "dev",
    dbType,
    host: "localhost",
    port: 5432,
    database: `${id}_db`,
    isActive: true,
  };
}

describe("ConnectionSelector search", () => {
  beforeAll(() => {
    // cmdk and Radix measure and scroll the list; jsdom implements neither.
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView ??= () => {};
  });

  it("narrows the list to the connections matching the typed text", async () => {
    const user = userEvent.setup();
    render(
      <ConnectionSelector
        connections={[
          connection("orders", "Orders DB", "postgres"),
          connection("billing", "Billing DB", "mysql"),
        ]}
        value=""
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("combobox"));
    expect(screen.getByText("Orders DB")).toBeInTheDocument();
    expect(screen.getByText("Billing DB")).toBeInTheDocument();

    await user.keyboard("bill");

    expect(screen.queryByText("Orders DB")).not.toBeInTheDocument();
    expect(screen.getByText("Billing DB")).toBeInTheDocument();
  });
});
