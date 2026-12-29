// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findSenderTenantIds } from "./senderTenants";

const mockFrom = vi.hoisted(() => vi.fn());
vi.mock("../_shared/supabaseAdmin.ts", () => ({
  supabaseAdmin: { from: mockFrom },
}));

const membership = (tenant_id: number, overrides = {}) => ({
  tenant_id,
  is_default: false,
  effective_from: "2020-01-01T00:00:00Z",
  effective_to: null,
  ...overrides,
});
const senderHas = (rows: unknown[]) =>
  mockFrom.mockReturnValue({
    select: () => ({
      eq: () => ({ eq: () => Promise.resolve({ data: rows, error: null }) }),
    }),
  });

describe("findSenderTenantIds", () => {
  beforeEach(() => mockFrom.mockReset());

  it("uses the only company of the sender", async () => {
    senderHas([membership(3)]);
    expect(await findSenderTenantIds("u")).toEqual([3]);
  });

  it("puts the main company first", async () => {
    senderHas([membership(1), membership(3, { is_default: true })]);
    expect(await findSenderTenantIds("u")).toEqual([3, 1]);
  });

  it("does not guess between companies when none is the main one", async () => {
    senderHas([membership(1), membership(3)]);
    expect(await findSenderTenantIds("u")).toEqual([]);
  });

  it("ignores a company the sender has left", async () => {
    senderHas([
      membership(1, { effective_to: "2021-01-01T00:00:00Z" }),
      membership(2),
    ]);
    expect(await findSenderTenantIds("u")).toEqual([2]);
  });
});
