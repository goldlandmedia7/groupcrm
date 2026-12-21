import { z } from "zod";
import {
  amount,
  dateOnly,
  optionalText,
  requiredText,
  todayInput,
} from "../misc/validation/fields";
import { PAYMENT_METHODS } from "../invoices/invoiceSchemas";

/**
 * Converting a lead needs the client's advance payment; the database checks
 * the same rules (crm_convert_deal_to_project).
 */
export const convertLeadSchema = (today = todayInput()) =>
  z
    .object({
      contractValue: amount("Contract value"),
      targetDate: dateOnly("Target completion date").refine(
        (value) => value >= today,
        "Target completion cannot be in the past",
      ),
      engineerId: z.string(),
      siteLocation: requiredText("Site location", 200),
      scope: optionalText("Scope", 4000),
      advanceAmount: amount("Advance received", { allowZero: false }),
      advancePaidOn: dateOnly("Advance payment date").refine(
        (value) => value <= today,
        "The advance payment date cannot be in the future",
      ),
      advanceMethod: z.enum(PAYMENT_METHODS, "Choose how the advance was paid"),
      advanceReference: optionalText("Reference", 80),
    })
    .superRefine((data, context) => {
      if (data.contractValue > 0 && data.advanceAmount > data.contractValue) {
        context.addIssue({
          code: "custom",
          path: ["advanceAmount"],
          message: "The advance cannot be more than the contract value",
        });
      }
      if (data.advanceMethod !== "cash" && !data.advanceReference) {
        context.addIssue({
          code: "custom",
          path: ["advanceReference"],
          message: "Enter the transfer, cheque or card reference",
        });
      }
    });

export type ConvertLeadInput = z.output<ReturnType<typeof convertLeadSchema>>;
