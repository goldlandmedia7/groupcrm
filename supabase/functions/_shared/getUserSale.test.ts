// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { supabaseAdmin, query } = vi.hoisted(() => {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
    update: vi.fn(),
    maybeSingle: vi.fn(),
  };
  return { supabaseAdmin: { from: vi.fn(() => query) }, query };
});

vi.mock("./supabaseAdmin.ts", () => ({ supabaseAdmin }));

import { getUserSale } from "./getUserSale.ts";

describe("getUserSale", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.is.mockReturnValue(query);
    query.update.mockReturnValue(query);
  });

  it("returns the profile explicitly linked to the auth UUID", async () => {
    const linked = { id: 4, user_id: "user-1", status: "active" };
    query.maybeSingle.mockResolvedValueOnce({ data: linked, error: null });

    await expect(
      getUserSale({ id: "user-1", email: "user@example.com" } as never),
    ).resolves.toBe(linked);
    expect(supabaseAdmin.from).toHaveBeenCalledTimes(1);
    expect(query.update).not.toHaveBeenCalled();
  });

  it("links a matching legacy profile only when it has no auth UUID", async () => {
    const legacy = { id: 9, user_id: null, email: "user@example.com" };
    const linked = { ...legacy, user_id: "user-1", status: "active" };
    query.maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: legacy, error: null })
      .mockResolvedValueOnce({ data: linked, error: null });

    await expect(
      getUserSale({ id: "user-1", email: "user@example.com" } as never),
    ).resolves.toBe(linked);
    expect(query.is).toHaveBeenCalledWith("user_id", null);
    expect(query.update).toHaveBeenCalledWith({ user_id: "user-1" });
  });

  it("does not take over a profile linked to a different auth UUID", async () => {
    query.maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: { id: 9, user_id: "another-user" },
        error: null,
      });

    await expect(
      getUserSale({ id: "user-1", email: "user@example.com" } as never),
    ).resolves.toBeNull();
    expect(query.update).not.toHaveBeenCalled();
  });
});
