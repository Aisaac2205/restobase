import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import { UsersFilters } from "../UsersFilters";

describe("UsersFilters i18n", () => {
  afterEach(async () => {
    await i18n.changeLanguage("es");
  });

  it("renders English labels and placeholders when locale is en", async () => {
    await i18n.changeLanguage("en");
    const user = userEvent.setup();
    render(
      <UsersFilters filters={{ search: "", role: "" }} onChange={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: /filters/i }));

    expect(screen.getByPlaceholderText("Name...")).toBeInTheDocument();
    expect(screen.getByText("Role")).toBeInTheDocument();
    expect(screen.queryByText("Todos los roles")).not.toBeInTheDocument();
  });
});
