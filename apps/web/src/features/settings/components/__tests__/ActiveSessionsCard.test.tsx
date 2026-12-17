import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActiveSessionsCard } from "../ActiveSessionsCard";

const mockListSessions = vi.fn();

vi.mock("@/shared/lib/auth-client", () => ({
  authClient: {
    listSessions: (...args: unknown[]) => mockListSessions(...args),
    revokeSession: vi.fn(),
  },
}));

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveSessionsCard userId="u-1" sessionId="s-1" />
    </QueryClientProvider>,
  );
}

describe("ActiveSessionsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("surfaces an error alert instead of the empty state when listSessions fails", async () => {
    mockListSessions.mockResolvedValueOnce({
      data: null,
      error: { message: "Session service unavailable" },
    });

    renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Session service unavailable",
    );
    expect(
      screen.queryByText("No se encontraron sesiones activas."),
    ).not.toBeInTheDocument();
  });
});
