import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  row: null as { id: number; status: string; created_at: string } | null,
  rpc: vi.fn(),
}));
vi.mock("../providers/supabase/supabase", () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: async () => ({
      data: db.row?.status === "ringing" ? [db.row] : [],
      error: null,
    }),
    maybeSingle: async () => ({ data: db.row, error: null }),
  };
  return { getSupabaseClient: () => ({ from: () => query, rpc: db.rpc }) };
});

import { findRingingCallFor } from "./callsApi";

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

beforeEach(() => {
  db.rpc.mockReset().mockResolvedValue({ error: null });
});

it("finds a ringing call although this device's clock is ahead", async () => {
  db.row = { id: 5, status: "ringing", created_at: minutesAgo(10) };
  expect((await findRingingCallFor("me"))?.id).toBe(5);
});

it("does not ring for a call that the database says is over", async () => {
  db.row = { id: 5, status: "ringing", created_at: minutesAgo(10) };
  db.rpc.mockImplementation(async () => {
    db.row = { ...db.row!, status: "missed" };
    return { error: null };
  });
  expect(await findRingingCallFor("me")).toBeNull();
});
