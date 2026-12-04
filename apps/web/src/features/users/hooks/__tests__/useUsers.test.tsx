import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useUsers, type UseUsersFilters } from "../useUsers";

const mockListUsers = vi.fn();

vi.mock("@/shared/lib/auth-client", () => ({
  authClient: {
    admin: {
      listUsers: (...args: unknown[]) => mockListUsers(...args),
    },
  },
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useUsers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps previous users and sets isPlaceholderData while fetching new filters", async () => {
    const user1 = { id: "u-1", name: "Ana", email: "ana@example.com", role: "admin", createdAt: "2026-01-01T00:00:00Z" };
    const user2 = { id: "u-2", name: "Luis", email: "luis@example.com", role: "user", createdAt: "2026-01-02T00:00:00Z" };
    let resolveSecond: (value: unknown) => void = () => {};

    mockListUsers
      .mockResolvedValueOnce({ data: { users: [user1], total: 1 }, error: null })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const { result, rerender } = renderHook(
      ({ filters }: { filters: UseUsersFilters }) => useUsers(filters),
      { wrapper: createWrapper(), initialProps: { filters: {} } },
    );

    await waitFor(() => expect(result.current.data?.users).toHaveLength(1));

    rerender({ filters: { search: "Luis" } });

    await waitFor(() => expect(mockListUsers).toHaveBeenCalledTimes(2));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.users[0].id).toBe("u-1");

    resolveSecond({ data: { users: [user2], total: 1 }, error: null });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.users[0].id).toBe("u-2");
  });
});
