import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { TenantProvider } from "@/hooks/useTenant";
import type { DuplicateMatch } from "../duplicates/duplicateApi";

const dupApi = vi.hoisted(() => ({ findDuplicates: vi.fn() }));
const rulesApi = vi.hoisted(() => ({ ruleForNewLead: vi.fn() }));
vi.mock("./leadRulesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...rulesApi,
}));
const inserted = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

vi.mock("../duplicates/duplicateApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...dupApi,
}));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        inserted.rows.push(row);
        return {
          select: () => ({
            single: async () => ({ data: { id: 99, ...row }, error: null }),
          }),
        };
      },
    }),
  }),
}));

import { LeadCreate } from "./LeadCreate";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 7, fullName: "Aisha Rahman" }),
};

const match = (overrides: Partial<DuplicateMatch>): DuplicateMatch => ({
  recordType: "lead",
  recordId: 41,
  tenantId: 1,
  label: "Villa fit-out · Palm",
  ownerName: "Omar Khan",
  matchedOn: "phone",
  canOpen: true,
  ...overrides,
});

const renderForm = () =>
  render(
    <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
      <TenantProvider>
        <LeadCreate />
      </TenantProvider>
    </CoreAdminContext>,
  );

describe("LeadCreate duplicate check", () => {
  beforeEach(() => {
    localStorage.setItem("atomic-crm-active-tenant", "goldland");
    dupApi.findDuplicates.mockReset();
    dupApi.findDuplicates.mockResolvedValue([]);
    rulesApi.ruleForNewLead.mockReset();
    rulesApi.ruleForNewLead.mockResolvedValue(null);
    inserted.rows = [];
  });

  it("shows the existing lead with its owner and a link when the phone is already used", async () => {
    dupApi.findDuplicates.mockResolvedValue([match({})]);
    renderForm();

    await page.getByPlaceholder("+971 50/52/55/58").fill("050 123 4567");

    const warning = page.getByRole("status", { name: "Possible duplicates" });
    await expect.element(warning).toBeVisible();
    const text = warning.element().textContent ?? "";
    expect(text).toMatch(/already in the CRM/);
    expect(text).toMatch(/owned by Omar Khan/);
    const link = page.getByRole("link", { name: "Villa fit-out · Palm" });
    expect(link.element().getAttribute("href")).toMatch(/\/leads\/41\/show$/);
    expect(dupApi.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 1, phone: "050 123 4567" }),
    );
  });

  it("tells the person a colleague's record exists without naming it", async () => {
    dupApi.findDuplicates.mockResolvedValue([
      match({
        recordId: null,
        label: null,
        ownerName: null,
        canOpen: false,
        matchedOn: "email",
      }),
    ]);
    renderForm();

    await page.getByPlaceholder("example@domain.ae").fill("buyer@example.com");

    const warning = page.getByRole("status", { name: "Possible duplicates" });
    await expect.element(warning).toBeVisible();
    expect(warning.element().textContent).toMatch(
      /1 record you cannot open \(same email\) belongs to a colleague/,
    );
    expect(warning.element().querySelector("a")).toBeNull();
  });

  it("still lets the person save a duplicate with Save anyway", async () => {
    dupApi.findDuplicates.mockResolvedValue([match({})]);
    renderForm();

    await page.getByPlaceholder("+971 50/52/55/58").fill("0501234567");
    await page.getByRole("button", { name: "Save anyway" }).click();

    await expect.poll(() => inserted.rows.length).toBe(1);
    expect(inserted.rows[0]).toMatchObject({
      tenant_id: 1,
      normalized_phone: "0501234567",
    });
  });

  it("leaves the owner empty for the company rule when a rule applies", async () => {
    rulesApi.ruleForNewLead.mockResolvedValue("Website leads");
    renderForm();

    const option = page.getByLabelText("Assign automatically (Website leads)");
    await expect.element(option).toBeChecked();
    await page.getByRole("button", { name: "crm.lead.create" }).click();

    await expect.poll(() => inserted.rows.length).toBe(1);
    expect(inserted.rows[0]).toMatchObject({ tenant_id: 1, owner_id: null });
  });

  it("keeps the lead for the person who adds it when they untick the rule", async () => {
    rulesApi.ruleForNewLead.mockResolvedValue("Website leads");
    renderForm();

    await page.getByLabelText("Assign automatically (Website leads)").click();
    await page.getByRole("button", { name: "crm.lead.create" }).click();

    await expect.poll(() => inserted.rows.length).toBe(1);
    expect(inserted.rows[0]).toMatchObject({ owner_id: 7 });
  });

  it("keeps the lead for the person who adds it when no rule applies", async () => {
    renderForm();

    await expect
      .element(page.getByRole("button", { name: "crm.lead.create" }))
      .toBeVisible();
    expect(page.getByLabelText(/Assign automatically/).query()).toBeNull();
    await page.getByRole("button", { name: "crm.lead.create" }).click();

    await expect.poll(() => inserted.rows.length).toBe(1);
    expect(inserted.rows[0]).toMatchObject({ owner_id: 7 });
  });
});
