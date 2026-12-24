import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Company, Contact, Deal, Quotation } from "../types";
import { CreateQuoteModal, type NewQuotation } from "./CreateQuoteModal";
import { DEMO_TERMS } from "./terms/defaultTerms";

// The company's published master terms, without a backend.
vi.mock("./terms/quotationTermsApi", () => ({
  fetchPublishedTerms: () => Promise.resolve(DEMO_TERMS),
  fetchSnippets: () => Promise.resolve([]),
  saveSnippet: () => Promise.resolve(),
  deleteSnippet: () => Promise.resolve(),
}));

type Screen = Awaited<ReturnType<typeof render>>;
/** A step of the form, from the step bar. */
const step = (screen: Screen, name: string) =>
  screen
    .getByRole("navigation", { name: "Quotation steps" })
    .getByRole("button", { name: new RegExp(name) });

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

    // The lead's name becomes the project unless one was typed.
    await expect
      .element(screen.getByLabelText("Project", { exact: true }))
      .toHaveValue("Villa extension enquiry");

    await step(screen, "Pricing & payment").click();
    await screen.getByLabelText("Item 1 description").fill("Structural works");
    await screen.getByLabelText("Item 1 rate").fill("1000");
    await screen.getByRole("button", { name: "Create quotation" }).click();

    await vi.waitFor(() => expect(onCreateQuote).toHaveBeenCalledTimes(1));
    const saved = onCreateQuote.mock.calls[0][0];
    expect(saved.deal_id).toBe(7);
    expect(saved.client_company).toBe("Sample Holdings LLC");
    expect(saved.project_name).toBe("Villa extension enquiry");
    expect(saved).not.toHaveProperty("project_id");
    // The company's published general terms come with it (demo: version 1).
    expect(saved.terms_snapshot?.version).toBe(1);
    // No number typed: the server numbers it.
    expect(saved.quote_number).toBeUndefined();
    expect(saved.total_amount).toBe(1050);
    expect(saved.payment_milestones.map((m) => m.amount)).toEqual([525, 525]);
  });

  it("keeps scope and exclusions to this quotation, in the order given", async () => {
    const onSave = vi.fn<(quote: NewQuotation) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const screen = await render(
      <StoryWrapper data={data}>
        <CreateQuoteModal
          isOpen
          onClose={() => undefined}
          leads={[lead]}
          onSave={onSave}
        />
      </StoryWrapper>,
    );
    await screen
      .getByPlaceholder("e.g. Eng. Tariq Al-Falasi")
      .fill("Sam Client");
    await screen.getByLabelText("Location").fill("Dubai");
    // The number of a quote first made in Word.
    await screen.getByLabelText("Quotation number").fill(" GLE-412-NOV-2026 ");

    await step(screen, "Scope of works").click();
    await expect.element(screen.getByText(/No scope yet/)).toBeVisible();
    await screen.getByRole("button", { name: "Add Scope item" }).click();
    await screen
      .getByLabelText("Scope item 1", { exact: true })
      .fill("Obtain DCD permit");
    await screen.getByRole("button", { name: "Add Scope item" }).click();
    await screen
      .getByLabelText("Scope item 2", { exact: true })
      .fill("Obtain DM approval\nfor the mezzanine floor");
    await screen.getByRole("button", { name: "Move Scope item 2 up" }).click();

    await step(screen, "Exclusions").click();
    await screen.getByRole("button", { name: "Add Exclusion" }).click();
    await screen
      .getByLabelText("Exclusion 1", { exact: true })
      .fill("Authority fees");

    await step(screen, "Pricing & payment").click();
    await screen.getByLabelText("Item 1 rate").fill("35500");

    await step(screen, "Preview").click();
    await expect
      .element(screen.getByText("Work quotation").first())
      .toBeVisible();
    await expect
      .element(screen.getByText("Location: Dubai").first())
      .toBeVisible();
    await expect
      .element(screen.getByText("GLE-412-NOV-2026").first())
      .toBeVisible();
    await expect
      .element(
        screen
          .getByRole("heading", { name: "General terms & conditions" })
          .first(),
      )
      .toBeVisible();

    await screen.getByRole("button", { name: "Create quotation" }).click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.scope_items?.map((i) => i.text)).toEqual([
      "Obtain DM approval\nfor the mezzanine floor",
      "Obtain DCD permit",
    ]);
    expect(saved.exclusion_items?.map((i) => i.text)).toEqual([
      "Authority fees",
    ]);
    expect(saved.project_location).toBe("Dubai");
    expect(saved.quote_number).toBe("GLE-412-NOV-2026");
    expect(saved.vat_amount).toBe(1775);
    expect(saved.total_amount).toBe(37275);
  });

  it("refuses a quotation number with characters a number cannot have", async () => {
    const onSave = vi.fn<(quote: NewQuotation) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const screen = await render(
      <StoryWrapper data={data}>
        <CreateQuoteModal
          isOpen
          onClose={() => undefined}
          leads={[lead]}
          onSave={onSave}
        />
      </StoryWrapper>,
    );
    await screen
      .getByPlaceholder("e.g. Eng. Tariq Al-Falasi")
      .fill("Sam Client");
    await screen.getByLabelText("Quotation number").fill("<b>GLE</b>");
    await step(screen, "Pricing & payment").click();
    await screen.getByLabelText("Item 1 rate").fill("1000");
    await step(screen, "Preview").click();
    await screen.getByRole("button", { name: "Create quotation" }).click();

    await expect
      .element(
        screen
          .getByText("Use letters, numbers, spaces, dashes, dots or slashes")
          .first(),
      )
      .toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("refuses a schedule that does not add up and takes you to it", async () => {
    const onSave = vi.fn<(quote: NewQuotation) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const screen = await render(
      <StoryWrapper data={data}>
        <CreateQuoteModal
          isOpen
          onClose={() => undefined}
          leads={[lead]}
          onSave={onSave}
        />
      </StoryWrapper>,
    );
    await screen
      .getByPlaceholder("e.g. Eng. Tariq Al-Falasi")
      .fill("Sam Client");
    await step(screen, "Pricing & payment").click();
    await screen.getByLabelText("Item 1 rate").fill("1000");
    await screen.getByLabelText("Milestone 1 percentage").fill("60");
    await step(screen, "Client & project").click();

    await screen.getByRole("button", { name: "Create quotation" }).click();
    await expect
      .element(
        screen
          .getByText("Percentages add up to 110%; they must make 100%.")
          .first(),
      )
      .toBeVisible();
    expect(onSave).not.toHaveBeenCalled();

    // A fixed advance, with the rest split 50/50 by percentage.
    await screen
      .getByLabelText("Milestone 1 type")
      .selectOptions("Fixed amount");
    await screen.getByLabelText("Milestone 1 amount (AED)").fill("50");
    await screen.getByRole("button", { name: "Add milestone" }).click();
    await screen.getByLabelText("Milestone 3 percentage").fill("50");
    await screen.getByLabelText("Milestone 3 condition").fill("On completion");
    await screen.getByRole("button", { name: "Create quotation" }).click();

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.payment_milestones.map((m) => m.amount)).toEqual([
      50, 500, 500,
    ]);
    expect(saved.payment_milestones[0]).toMatchObject({
      type: "fixed",
      fixed_amount: 50,
    });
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
    // Its number can be corrected, and the form says so.
    await expect
      .element(screen.getByText(/You can correct the quotation number/))
      .toBeVisible();
    const numberField = screen.getByLabelText("Quotation number");
    await expect.element(numberField).toHaveValue("QT-2026-0041");
    await numberField.fill("GLE-400-NOV-2026");
    await step(screen, "Pricing & payment").click();
    await expect
      .element(screen.getByLabelText("Item 1 description"))
      .toHaveValue("Fit-out works");
    await expect
      .element(screen.getByText(/issued without master general terms/))
      .toBeVisible();

    await screen.getByLabelText("Item 1 rate").fill("200");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.status).toBe("sent");
    expect(saved.issue_date).toBe("2026-11-01");
    expect(saved.valid_until).toBe("2026-11-22");
    expect(saved.deal_id).toBe(8);
    expect(saved.total_amount).toBe(2100);
    expect(saved.quote_number).toBe("GLE-400-NOV-2026");
    expect(saved.payment_milestones.map((m) => m.amount)).toEqual([1050, 1050]);
    // An older quotation never picks up terms it was not issued with.
    expect(saved.terms_snapshot).toBeNull();
  });
});
