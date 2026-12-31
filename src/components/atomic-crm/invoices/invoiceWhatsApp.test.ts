import { describe, expect, it } from "vitest";
import type { Invoice } from "../types";
import {
  invoiceNotificationMessage,
  paymentReminderMessage,
  whatsAppUrl,
} from "./invoiceWhatsApp";

const SAMPLE_VALUES = [
  "+971501234567",
  "971501234567",
  "AE450260001002345678001",
  "Emirates NBD",
  "Commercial Project",
];

const invoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: 1,
  invoice_number: "INV-2026-001",
  tenant_id: 1,
  operating_company: "goldland",
  company_name: "Test Company",
  trn_number: "",
  client_name: "Sam Client",
  client_company: "",
  issue_date: "2026-12-01",
  due_date: "2026-12-31",
  currency: "AED",
  status: "pending",
  gross_amount: 1000,
  vat_rate: 0.05,
  vat_amount: 50,
  retention_rate: 0,
  retention_amount: 0,
  net_payable: 1050,
  amount_paid: 0,
  balance_due: 1050,
  ...overrides,
});

const expectNoSampleValues = (text: string) => {
  for (const value of SAMPLE_VALUES) expect(text).not.toContain(value);
};

describe("WhatsApp invoice messages", () => {
  it("never invents a phone, project or bank account when they are missing", () => {
    const bare = invoice();
    for (const message of [
      paymentReminderMessage(bare),
      invoiceNotificationMessage(bare),
    ]) {
      expectNoSampleValues(decodeURIComponent(whatsAppUrl(undefined, message)));
      expect(message).not.toContain("IBAN");
      expect(message).not.toContain("Bank");
      expect(message).not.toContain("Project:");
    }
  });

  it("names the document it is about", () => {
    const proforma = invoice({ document_type: "proforma" });
    expect(invoiceNotificationMessage(proforma)).toContain(
      "*PROFORMA INVOICE*",
    );
    expect(invoiceNotificationMessage(proforma)).not.toMatch(/tax invoice/i);

    const paid = invoice({
      document_type: "tax",
      status: "paid",
      amount_paid: 1050,
      balance_due: 0,
    });
    expect(invoiceNotificationMessage(paid)).toContain("*TAX INVOICE*");
    expect(invoiceNotificationMessage(paid)).not.toContain(
      "reply with payment",
    );
  });

  it("opens the chat picker instead of a number when no phone is saved", () => {
    expect(whatsAppUrl(undefined, "hi")).toBe("https://wa.me/?text=hi");
    expect(whatsAppUrl("  ", "hi")).toBe("https://wa.me/?text=hi");
  });

  it("sends to the saved phone, digits only", () => {
    expect(whatsAppUrl("+971 55 765 4321", "hi")).toBe(
      "https://wa.me/971557654321?text=hi",
    );
  });

  it("includes the real bank details and project when they are saved", () => {
    const full = invoice({
      project_name: "Villa 12",
      bank_name: "Our Bank",
      bank_iban: "AE000000000000000000001",
      retention_rate: 0.1,
      retention_amount: 100,
    });
    const reminder = paymentReminderMessage(full);
    expect(reminder).toContain("Project: Villa 12");
    expect(reminder).toContain("Bank: Our Bank");
    expect(reminder).toContain("IBAN: AE000000000000000000001");

    const notice = invoiceNotificationMessage(full);
    expect(notice).toContain("*Villa 12*");
    expect(notice).toContain("• IBAN: AE000000000000000000001");
    expect(notice).toContain("Retention Held (10%)");
    expect(notice).toContain("VAT (5%)");
  });
});
