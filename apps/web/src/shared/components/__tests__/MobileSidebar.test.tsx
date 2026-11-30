import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MobileSidebar } from "../MobileSidebar";
import type { AuthUser } from "@/shared/hooks/useAuth";
import { APP_SECTIONS } from "@/shared/lib/sections";

const mockUser: AuthUser = {
  id: "1",
  email: "admin@restobase.local",
  name: "Admin",
  role: "admin",
};

describe("MobileSidebar", () => {
  it("renders full-screen mobile menu with close button, user card, grouped sections, settings, and logout", () => {
    const onClose = vi.fn();
    const onLogout = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileSidebar
          user={mockUser}
          sections={APP_SECTIONS}
          onLogout={onLogout}
          onClose={onClose}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Close menu" })).toBeInTheDocument();
    expect(screen.getByAltText("Restobase")).toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByText(/admin@restobase\.local/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configuración" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Respaldos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Auditoría" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("closes the menu when navigating to a section", () => {
    const onClose = vi.fn();
    const onLogout = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileSidebar
          user={mockUser}
          sections={APP_SECTIONS}
          onLogout={onLogout}
          onClose={onClose}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("link", { name: "Respaldos" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
