import { describe, expect, it } from "vitest";
import { validateForm } from "../misc/validation/formErrors";
import { invoiceSchema, invoiceTotals, paymentSchema } from "./invoiceSchemas";
import { quoteSchema, quoteTotals } from "../quotes/quoteSchema";

const TODAY = "2026-12-18";

const validPayment = {
  amount: "500",
  method: "bank_transfer",
  reference: "TRF-1",
  bankName: "",
  paidOn: TODAY,
  notes: "",
};

const validInvoice = {
  tenantId: 1,
  projectId: "",
  quotationRef: "",
  clientName: "Tariq",
  clientCompany: "",
  clientTrn: "",
  clientPhone: "+971 50 123 4567",
  clientEmail: "",
  grossAmount: "100000",
  vatPercent: "5",
  retentionPercent: "10",
  issueDate: TODAY,
  dueDate: "2027-01-17",
  trnNumber: "100 234 567 800 003",
  bankName: "",
  bankIban: "ae45 0260 0010 0234 5678 001",
  notes: "",
};

describe("paymentSchema", () => {
  it("accepts a payment up to the balance due", () => {
    const result = validateForm(paymentSchema(500, TODAY), validPayment);
    expect(result.success).toBe(true);
    expect(result.data?.amount).toBe(500);
  });

  it("refuses overpayment, future dates and a missing reference", () => {
    const result = validateForm(paymentSchema(499.99, TODAY), {
      ...validPayment,
      reference: " ",
      paidOn: "2026-12-19",
    });
    expect(result.errors).toEqual({
      amount: expect.stringMatching(/more than the balance due/),
      reference: "Reference is required",
      paidOn: "Payment date cannot be in the future",
    });
  });
});

describe("invoiceSchema", () => {
  it("normalises TRN and IBAN", () => {
    const result = validateForm(invoiceSchema(TODAY), validInvoice);
    expect(result.success).toBe(true);
    expect(result.data?.trnNumber).toBe("100234567800003");
    expect(result.data?.bankIban).toBe("AE450260001002345678001");
  });

  it("explains every invalid field", () => {
    const result = validateForm(invoiceSchema(TODAY), {
      ...validInvoice,
      clientName: "",
      grossAmount: "0",
      retentionPercent: "60",
      dueDate: "2026-12-01",
      trnNumber: "12345",
      bankIban: "GB00",
      clientEmail: "nope",
    });
    expect(Object.keys(result.errors).sort()).toEqual([
      "bankIban",
      "clientEmail",
      "clientName",
      "dueDate",
      "grossAmount",
      "retentionPercent",
      "trnNumber",
    ]);
  });

  it("rejects a due date before the issue date", () => {
    const result = validateForm(invoiceSchema(TODAY), {
      ...validInvoice,
      dueDate: "2026-12-17",
    });
    expect(result.errors).toEqual({
      dueDate: "Due date cannot be before the issue date",
    });
  });

  it("computes totals the way the database does", () => {
    expect(invoiceTotals(100000, 5, 10)).toEqual({
      vat: 5000,
      retention: 10000,
      net: 95000,
    });
    expect(invoiceTotals(Number.NaN, 5, 10).net).toBe(0);
  });
});

describe("quoteSchema", () => {
  const validQuote = {
    tenantId: 1,
    dealId: "",
    validDays: "30",
    clientName: "Al Noor",
    clientCompany: "",
    clientPhone: "",
    clientEmail: "",
    trnNumber: "",
    lineItems: [
      {
        id: "a",
        description: "Permits",
        unit: "L.S.",
        quantity: "1",
        unit_price: "35000",
      },
      {
        id: "b",
        description: "Partitions",
        unit: "SQM",
        quantity: "150",
        unit_price: "180.5",
      },
    ],
    notes: "",
    issueDate: TODAY,
    projectName: "",
    projectLocation: "",
    projectCategory: "",
    scopeTitle: "",
    scopeStyle: "bullet",
    scopeItems: [],
    exclusionItems: [],
    vatPercent: "5",
    milestones: [],
  };

  it("accepts a quotation and totals it like the database", () => {
    expect(validateForm(quoteSchema, validQuote).success).toBe(true);
    expect(quoteTotals(validQuote.lineItems)).toEqual({
      subtotal: 62075,
      vat: 3103.75,
      total: 65178.75,
    });
  });

  it("flags the exact line and field that is wrong", () => {
    const result = validateForm(quoteSchema, {
      ...validQuote,
      lineItems: [
        validQuote.lineItems[0],
        {
          id: "c",
          description: " ",
          unit: "SQM",
          quantity: "0",
          unit_price: "-1",
        },
      ],
    });
    expect(result.errors).toEqual({
      "lineItems.1.description": "Description is required",
      "lineItems.1.quantity": "Quantity must be more than 0",
      "lineItems.1.unit_price": "Rate cannot be negative",
    });
  });

  it("needs at least one line item", () => {
    const result = validateForm(quoteSchema, { ...validQuote, lineItems: [] });
    expect(result.errors).toEqual({ lineItems: "Add at least one line item" });
  });
});
