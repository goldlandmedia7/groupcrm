import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));

import { findDuplicates } from "./duplicateApi";

describe("findDuplicates", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("does not ask the server when the phone is too short and the email incomplete", async () => {
    const result = await findDuplicates({
      tenantId: 1,
      phone: "050",
      email: "buyer@",
    });

    expect(result).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends the trimmed phone and lower-cased email for the company and maps the answer", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          record_type: "contact",
          record_id: null,
          tenant_id: 1,
          label: null,
          owner_name: null,
          matched_on: "email",
          can_open: false,
        },
      ],
      error: null,
    });

    const result = await findDuplicates({
      tenantId: 1,
      phone: " +971 50 123 4567 ",
      email: " Buyer@Example.com ",
      excludeType: "contact",
      excludeId: 12,
    });

    expect(rpc).toHaveBeenCalledWith("crm_find_duplicates", {
      _tenant_id: 1,
      _phone: "+971 50 123 4567",
      _email: "buyer@example.com",
      _exclude_type: "contact",
      _exclude_id: 12,
    });
    expect(result).toEqual([
      {
        recordType: "contact",
        recordId: null,
        tenantId: 1,
        label: null,
        ownerName: null,
        matchedOn: "email",
        canOpen: false,
      },
    ]);
  });

  it("reports a server refusal as an error", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: "Sign in to check for duplicates" },
    });

    await expect(
      findDuplicates({ tenantId: 1, phone: "0501234567" }),
    ).rejects.toThrow("Sign in to check for duplicates");
  });
});
