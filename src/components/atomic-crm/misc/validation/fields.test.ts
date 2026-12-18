import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  addDaysInput,
  amount,
  dateOnly,
  optionalEmail,
  optionalPhone,
  optionalUrl,
  requiredText,
  todayInput,
} from "./fields";
import { toFieldErrors, validateForm } from "./formErrors";

const firstError = (schema: z.ZodType, value: unknown) => {
  const result = schema.safeParse(value);
  return result.success ? null : result.error.issues[0].message;
};

describe("validation fields", () => {
  it("requires trimmed text and caps its length", () => {
    const name = requiredText("Name", 5);
    expect(firstError(name, "   ")).toBe("Name is required");
    expect(firstError(name, "abcdef")).toBe(
      "Name must be 5 characters or fewer",
    );
    expect(name.parse("  Ada ")).toBe("Ada");
  });

  it("accepts UAE phone formats and rejects junk", () => {
    expect(optionalPhone.parse("+971 50 123 4567")).toBe("+971501234567");
    expect(optionalPhone.parse("050-123-4567")).toBe("0501234567");
    expect(optionalPhone.parse("")).toBe("");
    expect(optionalPhone.parse("+971 ")).toBe("");
    expect(firstError(optionalPhone, "12ab")).toMatch(/valid phone/);
    expect(firstError(optionalPhone, "123")).toMatch(/valid phone/);
  });

  it("validates optional emails", () => {
    expect(optionalEmail.parse("")).toBe("");
    expect(firstError(optionalEmail, "not-an-email")).toBe(
      "Enter a valid email address",
    );
  });

  it("parses money and rejects negatives, zero when required, and fractions of a fil", () => {
    expect(amount("Amount").parse("1250.50")).toBe(1250.5);
    expect(firstError(amount("Amount"), "-1")).toBe(
      "Amount cannot be negative",
    );
    expect(firstError(amount("Amount", { allowZero: false }), "0")).toBe(
      "Amount must be more than 0",
    );
    expect(firstError(amount("Amount"), "10.005")).toBe(
      "Amount can have at most 2 decimal places",
    );
    expect(firstError(amount("Amount"), "")).toBe("Amount must be a number");
    expect(firstError(amount("VAT", { max: 100 }), "101")).toMatch(
      /cannot be more than 100/,
    );
  });

  it("checks real calendar dates", () => {
    expect(firstError(dateOnly("Due date"), "2026-02-30")).toBe(
      "Enter a valid due date",
    );
    expect(dateOnly("Due date").parse("2026-02-28")).toBe("2026-02-28");
  });

  it("formats local dates and offsets", () => {
    const base = new Date(2026, 11, 31);
    expect(todayInput(base)).toBe("2026-12-31");
    expect(addDaysInput(1, base)).toBe("2027-01-01");
  });

  it("accepts only http(s) links", () => {
    expect(optionalUrl.parse("")).toBe("");
    expect(firstError(optionalUrl, "javascript:alert(1)")).toMatch(/https/);
    expect(optionalUrl.parse("https://drive.google.com/x")).toBe(
      "https://drive.google.com/x",
    );
  });

  it("maps nested issues to dotted field paths", () => {
    const schema = z.object({
      items: z.array(z.object({ qty: amount("Qty", { allowZero: false }) })),
    });
    const result = validateForm(schema, {
      items: [{ qty: "1" }, { qty: "0" }],
    });
    expect(result.success).toBe(false);
    expect(result.errors).toEqual({ "items.1.qty": "Qty must be more than 0" });
    expect(
      toFieldErrors(
        new z.ZodError([{ code: "custom", path: [], message: "x" }]),
      ),
    ).toEqual({ form: "x" });
  });
});
