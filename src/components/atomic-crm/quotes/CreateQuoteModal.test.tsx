import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Company, Contact, Deal } from "../types";
import { CreateQuoteModal, type NewQuotation } from "./CreateQuoteModal";

const lead = {
  id: 7,
  tenant_id: 1,
  name: "Villa extension enquiry",
  company_id: 3,
  contact_ids: [5],
} as unknown as Deal;

const archivedLead = {
  id: 8,
  tenant_id: 1,
  name: "Old warehouse enquiry",
  archived_at: "2026-01-01T00:00:00Z",
} as unknown as Deal;

const data = {
  companies: [{ id: 3, name: "Sample Holdings LLC" }] as unknown as Company[],
  contacts: [
    {
      id: 5,
      first_name: "Sam",
      last_name: "Client",
      email_jsonb: [{ email: "sam@example.com", type: "Work" }],
      phone_jsonb: [{ number: "+971 50 000 0000", type: "Work" }],
    },
  ] as unknown as Contact[],
};

describe("CreateQuoteModal", () => {
  it("sends the quotation to the chosen lead and fills in the lead's client", async () => {
    const onCreateQuote = vi.fn<(quote: NewQuotation) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const screen = await render(
      <StoryWrapper data={data}>
        <CreateQuoteModal
          isOpen
          onClose={() => undefined}
          leads={[lead, archivedLead]}
          onCreateQuote={onCreateQuote}
        />
      </StoryWrapper>,
    );

    const leadSelect = screen.getByLabelText("Lead / enquiry");
    await expect
      .element(screen.getByRole("option", { name: "Old warehouse enquiry" }))
      .not.toBeInTheDocument();
    await leadSelect.selectOptions("Villa extension enquiry");

    await expect
      .element(screen.getByLabelText("Client organisation"))
      .toHaveValue("Sample Holdings LLC");
    await expect
      .element(screen.getByPlaceholder("e.g. Eng. Tariq Al-Falasi"))
      .toHaveValue("Sam Client");
    await expect
      .element(screen.getByPlaceholder("client@company.ae"))
      .toHaveValue("sam@example.com");

    await screen.getByLabelText("Item 1 description").fill("Structural works");
    await screen.getByLabelText("Item 1 rate").fill("1000");
    await screen.getByRole("button", { name: "Create quotation" }).click();

    await vi.waitFor(() => expect(onCreateQuote).toHaveBeenCalledTimes(1));
    const saved = onCreateQuote.mock.calls[0][0];
    expect(saved.deal_id).toBe(7);
    expect(saved.client_company).toBe("Sample Holdings LLC");
    expect(saved).not.toHaveProperty("project_id");
  });
});
