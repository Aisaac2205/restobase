import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UsersPage from "../index";

const mockListUsers = vi.fn();

vi.mock("@/shared/lib/auth-client", () => ({
  authClient: {
    admin: {
      listUsers: (...args: unknown[]) => mockListUsers(...args),
    },
  },
}));

describe("UsersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a destructive alert when loading users fails", async () => {
    mockListUsers.mockResolvedValueOnce({
      data: null,
      error: { message: "Forbidden" },
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <UsersPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
  });
});
