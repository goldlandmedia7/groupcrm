import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Company, Contact, Deal, Quotation } from "../types";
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
          onSave={onCreateQuote}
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

  it("edits a quotation without changing its date, status or schedule", async () => {
    const quote = {
      id: 41,
      tenant_id: 1,
      quote_number: "QT-2026-0041",
      operating_company: "goldland",
      company_name: "Sample Company LLC",
      trn_number: "100000000000003",
      client_name: "Sam Client",
      client_company: "Sample Holdings LLC",
      deal_id: 8,
      issue_date: "2026-11-01",
      valid_until: "2026-11-22",
      currency: "AED",
      status: "sent",
      line_items: [
        {
          id: "line-1",
          description: "Fit-out works",
          unit: "SQM",
          quantity: 10,
          unit_price: 100,
          total: 1000,
        },
      ],
      subtotal: 1000,
      vat_rate: 0.05,
      vat_amount: 50,
      total_amount: 1050,
      payment_milestones: [
        { id: "m1", percentage: 50, description: "Advance", amount: 525 },
        { id: "m2", percentage: 50, description: "Handover", amount: 525 },
      ],
      notes: "Prices in AED.",
    } as unknown as Quotation;
    const onSave = vi.fn<(quote: NewQuotation) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const screen = await render(
      <StoryWrapper data={data}>
        <CreateQuoteModal
          isOpen
          quote={quote}
          onClose={() => undefined}
          leads={[lead, archivedLead]}
          onSave={onSave}
        />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByRole("heading", { name: "Edit QT-2026-0041" }))
      .toBeVisible();
    // The quotation's own (archived) lead stays selectable.
    await expect
      .element(screen.getByLabelText("Lead / enquiry"))
      .toHaveValue("8");
    await expect
      .element(screen.getByLabelText("Issuing company *"))
      .toBeDisabled();
    await expect
      .element(screen.getByLabelText("Item 1 description"))
      .toHaveValue("Fit-out works");

    await screen.getByLabelText("Item 1 rate").fill("200");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.status).toBe("sent");
    expect(saved.issue_date).toBe("2026-11-01");
    expect(saved.valid_until).toBe("2026-11-22");
    expect(saved.deal_id).toBe(8);
    expect(saved.total_amount).toBe(2100);
    expect(saved.payment_milestones.map((m) => m.amount)).toEqual([1050, 1050]);
  });
});
