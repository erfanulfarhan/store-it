import { describe, it, expect, vi } from "vitest";

const deleteSessionMock = vi.fn().mockRejectedValue(new Error("No session"));
const cookieStore = { delete: vi.fn(), set: vi.fn(), get: vi.fn() };

// signOut is called from a Client Component's onClick (once Task 7 builds
// the button), never from a page render, so mocking next/headers here is
// exactly what a real Route Handler / Server Action call sees: a cookie
// jar it is allowed to mutate, without needing an actual Next.js request.
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve(cookieStore),
}));

// Real lib/appwrite/client.ts starts with `import "server-only"`, which
// refuses to load outside a Next.js server request. Mocking the whole
// module sidesteps that without needing a running server.
vi.mock("@/lib/appwrite/client", () => ({
  SESSION_COOKIE: "slate-session",
  createSessionClient: () =>
    Promise.resolve({ account: { deleteSession: deleteSessionMock } }),
  createAdminClient: () => ({}),
  redeemEmailToken: vi.fn(),
}));

const { signOut } = await import("@/lib/actions/user.actions");

describe("signOut", () => {
  it("reports success and clears the cookie even when deleteSession throws", async () => {
    const result = await signOut();

    expect(result).toEqual({ ok: true, data: null });
    expect(cookieStore.delete).toHaveBeenCalledWith("slate-session");
  });
});
