import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import i18n from "@/i18n";
import { authClient } from "@/shared/lib/auth-client";
import {
  clearSessionRejected,
  isSessionRejected,
  markSessionRejected,
} from "@/shared/lib/session-rejected";
import { __internalReset as resetTheme, useTheme } from "@/shared/hooks/useTheme";
import { LOGIN_THEME_COLOR, SIDEBAR_THEME_COLOR } from "@/shared/lib/viewport-theme-color";
import { renderHook, act } from "@testing-library/react";
import LoginPage from "../LoginPage";

vi.mock("@/shared/lib/auth-client", () => ({
  authClient: {
    useSession: vi.fn(),
    signIn: { email: vi.fn() },
  },
}));

// The brand panel paints a WebGL shader, which jsdom cannot provide.
vi.mock("@paper-design/shaders-react", () => ({
  GrainGradient: () => null,
}));

const signInEmail = vi.mocked(authClient.signIn.email);

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>Dashboard screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function submitCredentials(
  user: ReturnType<typeof userEvent.setup>,
  { email = "admin@restobase.local", password = "s3cret-pass" } = {},
) {
  await user.type(screen.getByLabelText("Correo electrónico"), email);
  await user.type(screen.getByLabelText("Contraseña"), password);
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authClient.useSession).mockReturnValue({
      data: null,
      isPending: false,
    } as unknown as ReturnType<typeof authClient.useSession>);
  });

  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage("es");
  });

  describe("when the API cannot be reached", () => {
    it("tells the user and lets them try again", async () => {
      const user = userEvent.setup();
      signInEmail.mockRejectedValue(new TypeError("Failed to fetch"));
      renderLoginPage();

      await submitCredentials(user);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
      );
      expect(
        screen.getByRole("button", { name: "Iniciar sesión" }),
      ).toBeEnabled();
      expect(screen.queryByText("Iniciando sesión...")).not.toBeInTheDocument();
    });

    it("words the message in the interface language", async () => {
      const user = userEvent.setup();
      await i18n.changeLanguage("en");
      signInEmail.mockRejectedValue(new TypeError("Failed to fetch"));
      renderLoginPage();

      await user.type(screen.getByLabelText("Email address"), "admin@restobase.local");
      await user.type(screen.getByLabelText("Password"), "s3cret-pass");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "We couldn't reach the server. Check your connection and try again.",
      );
      expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    });

    it("drops the message and signs in once the retry succeeds", async () => {
      const user = userEvent.setup();
      signInEmail
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce({ data: {}, error: null } as never);
      renderLoginPage();

      await submitCredentials(user);
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

      expect(await screen.findByText("Dashboard screen")).toBeInTheDocument();
      expect(signInEmail).toHaveBeenCalledTimes(2);
    });
  });

  describe("when the API answers", () => {
    it("shows the message the server gives for refused credentials", async () => {
      const user = userEvent.setup();
      signInEmail.mockResolvedValue({
        data: null,
        error: { message: "Invalid email or password", status: 401 },
      } as never);
      renderLoginPage();

      await submitCredentials(user);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Invalid email or password",
      );
      expect(
        screen.getByRole("button", { name: "Iniciar sesión" }),
      ).toBeEnabled();
    });

    it("falls back to the generic credentials message when the server gives none", async () => {
      const user = userEvent.setup();
      signInEmail.mockResolvedValue({
        data: null,
        error: { status: 401 },
      } as never);
      renderLoginPage();

      await submitCredentials(user);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo.",
      );
    });

    it("sends the user to the dashboard after a successful sign-in", async () => {
      const user = userEvent.setup();
      signInEmail.mockResolvedValue({ data: {}, error: null } as never);
      renderLoginPage();

      await submitCredentials(user);

      expect(await screen.findByText("Dashboard screen")).toBeInTheDocument();
      expect(signInEmail).toHaveBeenCalledWith({
        email: "admin@restobase.local",
        password: "s3cret-pass",
      });
    });

    it("forgets a rejected-session note once the user signs in again", async () => {
      const user = userEvent.setup();
      markSessionRejected();
      signInEmail.mockResolvedValue({ data: {}, error: null } as never);
      renderLoginPage();

      await submitCredentials(user);

      await screen.findByText("Dashboard screen");
      expect(isSessionRejected()).toBe(false);
    });
  });

  describe("when the browser still holds a session", () => {
    beforeEach(() => {
      clearSessionRejected();
      vi.mocked(authClient.useSession).mockReturnValue({
        data: { user: { id: "u1", email: "ana@restobase.local", name: "Ana", role: "admin" } },
        isPending: false,
      } as unknown as ReturnType<typeof authClient.useSession>);
    });

    afterEach(() => {
      clearSessionRejected();
    });

    it("sends the visitor on to the app", async () => {
      renderLoginPage();

      expect(await screen.findByText("Dashboard screen")).toBeInTheDocument();
    });

    it("shows the form instead when the API rejected that session and it could not be ended", async () => {
      markSessionRejected();

      renderLoginPage();

      expect(await screen.findByLabelText("Correo electrónico")).toBeInTheDocument();
      expect(screen.queryByText("Dashboard screen")).not.toBeInTheDocument();
    });
  });

  describe("viewport and theme isolation", () => {
    beforeEach(() => {
      localStorage.removeItem("restobase:theme");
      resetTheme();
      document.head.innerHTML = `
        <meta name="theme-color" content="#ECEBE8" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0E0E11" media="(prefers-color-scheme: dark)" />
      `;
    });

    afterEach(() => {
      localStorage.removeItem("restobase:theme");
      resetTheme();
      document.head.innerHTML = "";
    });

    it("forces white viewport and strips dark mode while mounted, then restores dark theme on exit", () => {
      const { result } = renderHook(() => useTheme());
      act(() => result.current.setTheme("dark"));
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

      const { unmount } = renderLoginPage();
      expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
      expect(
        document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
      ).toBe(LOGIN_THEME_COLOR);
      expect(document.documentElement.style.backgroundColor).toBe("rgb(255, 255, 255)");

      unmount();
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
      expect(
        document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
      ).toBe(SIDEBAR_THEME_COLOR.dark);
    });

    it("keeps dark theme intact and hides the white login form while the session is pending", () => {
      const { result } = renderHook(() => useTheme());
      act(() => result.current.setTheme("dark"));
      vi.mocked(authClient.useSession).mockReturnValue({
        data: null,
        isPending: true,
      } as unknown as ReturnType<typeof authClient.useSession>);

      renderLoginPage();

      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
      expect(
        document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
      ).not.toBe(LOGIN_THEME_COLOR);
      expect(screen.queryByLabelText("Correo electrónico")).not.toBeInTheDocument();
    });

    it("localizes the password visibility toggle aria-label in Spanish", () => {
      renderLoginPage();

      expect(
        screen.getByRole("button", { name: "Mostrar contraseña" }),
      ).toBeInTheDocument();
    });
  });
});
