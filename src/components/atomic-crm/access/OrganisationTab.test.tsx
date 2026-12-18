import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import type * as OrgApi from "./orgApi";

const org = vi.hoisted(() => ({
  loadDepartments: vi.fn(),
  loadOrgPeople: vi.fn(),
  setReporting: vi.fn(),
  saveDepartment: vi.fn(),
}));

vi.mock("./orgApi", async (importOriginal) => ({
  ...(await importOriginal<typeof OrgApi>()),
  ...org,
}));
vi.mock("@/hooks/useRealtimeSync", () => ({ useRealtimeSync: () => {} }));

import { OrganisationTab } from "./OrganisationTab";

const AISHA = {
  user_id: "00000000-0000-4000-8000-00000000000a",
  sale_id: 10,
  first_name: "Aisha",
  last_name: "Rahman",
  email: "aisha@example.com",
  department_id: null,
  department_name: null,
  manager_user_id: null,
  role_label: "Sales",
};
const OMAR = {
  ...AISHA,
  user_id: "00000000-0000-4000-8000-00000000000b",
  sale_id: 11,
  first_name: "Omar",
  last_name: "Khalid",
  email: "omar@example.com",
  role_label: "Company manager",
};
const COMPANIES = [{ id: 1, name: "Goldland Contracting LLC" }];

describe("OrganisationTab", () => {
  beforeEach(() => {
    Object.values(org).forEach((mock) => mock.mockReset());
    org.loadDepartments.mockResolvedValue([
      { id: 5, name: "Sales", head_user_id: OMAR.user_id, is_active: true },
    ]);
    org.loadOrgPeople.mockResolvedValue([AISHA, OMAR]);
    org.setReporting.mockResolvedValue(undefined);
  });

  it("lists departments with their head and saves a new manager", async () => {
    const screen = await render(
      <OrganisationTab companies={COMPANIES} defaultTenantId={1} />,
    );

    await expect.element(screen.getByText(/Head: Omar Khalid/)).toBeVisible();
    await screen
      .getByRole("combobox", { name: "Manager of Aisha Rahman" })
      .selectOptions("Omar Khalid");

    await expect
      .poll(() => org.setReporting.mock.calls[0]?.[0])
      .toEqual({
        tenantId: 1,
        userId: AISHA.user_id,
        departmentId: null,
        managerUserId: OMAR.user_id,
      });
  });

  it("shows the database's reason when a reporting line is refused", async () => {
    org.setReporting.mockRejectedValue(
      new Error("This reporting line would create a loop"),
    );
    const screen = await render(
      <OrganisationTab companies={COMPANIES} defaultTenantId={1} />,
    );

    await screen
      .getByRole("combobox", { name: "Manager of Omar Khalid" })
      .selectOptions("Aisha Rahman");

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("This reporting line would create a loop");
    await expect
      .element(screen.getByRole("combobox", { name: "Manager of Omar Khalid" }))
      .toHaveValue("");
  });
});
