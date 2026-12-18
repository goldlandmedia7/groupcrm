import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, memoryStore } from "ra-core";
import type { Invoice } from "../types";

const api = vi.hoisted(() => ({ recordInvoicePayment: vi.fn() }));
vi.mock("./financeApi", () => api);

import { RecordPaymentModal } from "./RecordPaymentModal";

const invoice = {
  id: 9,
  invoice_number: "GL-INV-2026-001",
  client_company: "Al Noor LLC",
  net_payable: 95000,
  balance_due: 45000,
  amount_paid: 50000,
} as Invoice;

const renderModal = (onPaymentRecorded = vi.fn()) =>
  render(
    <CoreAdminContext store={memoryStore()}>
      <RecordPaymentModal
        invoice={invoice}
        isOpen
        onClose={() => {}}
        onPaymentRecorded={onPaymentRecorded}
      />
    </CoreAdminContext>,
  );

describe("RecordPaymentModal", () => {
  beforeEach(() => {
    api.recordInvoicePayment.mockReset();
  });

  it("explains overpayment and a missing reference instead of saving", async () => {
    const screen = await renderModal();

    await screen.getByLabelText(/payment amount/i).fill("45000.01");
    await screen.getByRole("button", { name: "Record payment" }).click();

    await expect
      .element(screen.getByText(/more than the balance due/))
      .toBeVisible();
    await expect
      .element(screen.getByText("Reference is required"))
      .toBeVisible();
    await expect
      .element(screen.getByLabelText(/payment amount/i))
      .toHaveAttribute("aria-invalid", "true");
    expect(api.recordInvoicePayment).not.toHaveBeenCalled();
  });

  it("records a valid payment and hands back the updated invoice", async () => {
    const updated = { ...invoice, balance_due: 0, status: "paid" } as Invoice;
    api.recordInvoicePayment.mockResolvedValue(updated);
    const onPaymentRecorded = vi.fn();
    const screen = await renderModal(onPaymentRecorded);

    await screen.getByLabelText(/reference/i).fill("CHQ-7");
    await screen.getByRole("button", { name: "Cheque" }).click();
    await screen.getByRole("button", { name: "Record payment" }).click();

    await expect.poll(() => onPaymentRecorded.mock.calls[0]?.[0]).toBe(updated);
    expect(api.recordInvoicePayment).toHaveBeenCalledWith(
      9,
      expect.objectContaining({
        amount: 45000,
        method: "cheque",
        reference: "CHQ-7",
      }),
    );
  });

  it("shows the server's reason when the save is refused", async () => {
    api.recordInvoicePayment.mockRejectedValue(
      new Error(
        "You do not have permission to record payments for this company.",
      ),
    );
    const screen = await renderModal();

    await screen.getByLabelText(/reference/i).fill("TRF-1");
    await screen.getByRole("button", { name: "Record payment" }).click();

    await expect
      .element(screen.getByText(/do not have permission to record payments/))
      .toBeVisible();
  });
});
