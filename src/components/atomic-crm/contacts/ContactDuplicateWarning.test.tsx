import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  CoreAdminContext,
  Form,
  RecordContextProvider,
  memoryStore,
} from "ra-core";

const dupApi = vi.hoisted(() => ({ findDuplicates: vi.fn() }));
vi.mock("../duplicates/duplicateApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...dupApi,
}));

import { ContactDuplicateWarning } from "./ContactDuplicateWarning";

const renderInForm = (record: Record<string, unknown> | undefined) =>
  render(
    <CoreAdminContext store={memoryStore()}>
      <RecordContextProvider value={record}>
        <Form record={record}>
          <ContactDuplicateWarning />
        </Form>
      </RecordContextProvider>
    </CoreAdminContext>,
  );

describe("ContactDuplicateWarning", () => {
  beforeEach(() => {
    dupApi.findDuplicates.mockReset();
  });

  it("checks the contact's first complete phone and email in its company, leaving itself out", async () => {
    dupApi.findDuplicates.mockResolvedValue([
      {
        recordType: "lead",
        recordId: 8,
        tenantId: 2,
        label: "Office network upgrade",
        ownerName: "Sara Ali",
        matchedOn: "phone",
        canOpen: true,
      },
    ]);

    renderInForm({
      id: 12,
      tenant_id: 2,
      phone_jsonb: [{ number: "" }, { number: "+971 4 555 1234" }],
      email_jsonb: [{ email: "sales@" }, { email: "Buyer@Example.com" }],
    });

    const warning = page.getByRole("status", { name: "Possible duplicates" });
    await expect.element(warning).toBeVisible();
    expect(warning.element().textContent).toMatch(/owned by Sara Ali/);
    expect(dupApi.findDuplicates).toHaveBeenCalledWith({
      tenantId: 2,
      phone: "+971 4 555 1234",
      email: "buyer@example.com",
      excludeType: "contact",
      excludeId: 12,
    });
  });
});
