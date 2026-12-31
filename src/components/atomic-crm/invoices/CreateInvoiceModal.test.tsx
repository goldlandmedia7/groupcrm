import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { StoryWrapper } from "@/test/StoryWrapper";
import type { Invoice } from "../types";
import { CreateInvoiceModal, type NewInvoice } from "./CreateInvoiceModal";

const invoice = (amountPaid: number) =>
  ({
    id: 12,
    invoice_number: "INV-2026-0012",
    tenant_id: 1,
    operating_company: "goldland",
    company_name: "Sample Company LLC",
    trn_number: "100000000000003",
    quotation_ref: "QT-2026-0099",
    client_name: "Sam Client",
    client_company: "Sample Holdings LLC",
    issue_date: "2026-11-01",
    due_date: "2026-12-01",
    currency: "AED",
    gross_amount: 10000,
    vat_rate: 0.05,
    vat_amount: 500,
    retention_rate: 0.1,
    retention_amount: 1000,
    net_payable: 9500,
    amount_paid: amountPaid,
    balance_due: 9500 - amountPaid,
    status: amountPaid ? "partially_paid" : "pending",
    notes: "",
  }) as unknown as Invoice;

const renderForm = (inv: Invoice) => {
  const onSave = vi.fn<(data: NewInvoice) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const screen = render(
    <StoryWrapper data={{ projects: [], quotations: [] } as never}>
      <CreateInvoiceModal
        isOpen
        invoice={inv}
        onClose={() => undefined}
        onSave={onSave}
      />
    </StoryWrapper>,
  );
  return { screen, onSave };
};

describe("CreateInvoiceModal (editing)", () => {
  it("loads the invoice and saves changed amounts", async () => {
    const { screen: pending, onSave } = renderForm(invoice(0));
    const screen = await pending;

    await expect
      .element(screen.getByRole("heading", { name: "Edit INV-2026-0012" }))
      .toBeVisible();
    // The saved quotation reference stays, even though that quote isn't listed.
    await expect
      .element(screen.getByLabelText("Quotation"))
      .toHaveValue("QT-2026-0099");
    await expect.element(screen.getByLabelText("Retention %")).toHaveValue(10);

    await screen.getByLabelText("Amount before VAT (AED) *").fill("20000");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved.gross_amount).toBe(20000);
    expect(saved.quotation_ref).toBe("QT-2026-0099");
    expect(saved.issue_date).toBe("2026-11-01");
  });

  it("saves the client's TRN and refuses one that is not 15 digits", async () => {
    const { screen: pending, onSave } = renderForm(invoice(0));
    const screen = await pending;

    await screen.getByLabelText("Client TRN").fill("12345");
    await screen.getByRole("button", { name: "Save changes" }).click();
    await expect
      .element(screen.getByText("Client TRN must be 15 digits"))
      .toBeVisible();
    expect(onSave).not.toHaveBeenCalled();

    await screen.getByLabelText("Client TRN").fill("100 2345 6780 0003");
    await screen.getByRole("button", { name: "Save changes" }).click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].client_trn).toBe("100234567800003");
  });

  it("locks the amounts once a payment has been received", async () => {
    const { screen: pending, onSave } = renderForm(invoice(2000));
    const screen = await pending;

    await expect
      .element(screen.getByLabelText("Amount before VAT (AED) *"))
      .toBeDisabled();
    await expect.element(screen.getByLabelText("VAT %")).toBeDisabled();
    await expect
      .element(screen.getByText(/amounts and issue date are locked/))
      .toBeVisible();

    await screen.getByLabelText("Terms and notes").fill("Paid in two parts");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].notes).toBe("Paid in two parts");
  });
});
