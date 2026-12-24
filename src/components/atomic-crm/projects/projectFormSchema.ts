import { z } from "zod";
import { MAX_AMOUNT, optionalDocumentNumber } from "../misc/validation/fields";
import { PROJECT_STAGES } from "./projectStages";

/**
 * The project budget in AED. People type "1,500,000" or "1 500 000", so
 * separators are dropped; anything else that is not a number is refused rather
 * than saved as 0. Empty means 0.
 */
export const contractValueField = z
  .string()
  .trim()
  .transform((value) => value.replace(/[,\s]/g, ""))
  .refine(
    (value) => value === "" || /^\d+(\.\d{1,2})?$/.test(value),
    "Enter the amount in AED, for example 1,500,000",
  )
  .refine(
    (value) => value === "" || Number(value) <= MAX_AMOUNT,
    `The amount cannot be more than ${MAX_AMOUNT.toLocaleString("en-AE")}`,
  )
  .transform((value) => (value === "" ? 0 : Number(value)));

const dateOnly = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
}, "Enter a valid completion date");

/** Typed in, e.g. GLP-04-JAN-2026; empty means numbered automatically. */
const referenceNoField = optionalDocumentNumber("reference number");

export const projectFormSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(160),
  referenceNo: referenceNoField.default(""),
  tenantId: z.coerce.number().int().min(1).max(3),
  stageId: z
    .string()
    .refine(
      (value) => PROJECT_STAGES.some((stage) => stage.id === value),
      "Select a valid project stage",
    ),
  contractValue: contractValueField,
  targetDate: dateOnly,
  siteLocation: z
    .string()
    .trim()
    .max(250, "Location must be 250 characters or less"),
  scopeSummary: z
    .string()
    .trim()
    .max(2000, "Scope must be 2000 characters or less"),
});

export type ProjectFormValues = z.input<typeof projectFormSchema>;

export const PROJECT_STATUSES = [
  { id: "in_progress", label: "In progress" },
  { id: "on_hold", label: "On hold" },
  { id: "delayed", label: "Delayed" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number]["id"];

const optionalDate = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || dateOnly.safeParse(value).success,
    "Enter a valid date",
  );

/**
 * Editing a project. The company is fixed once created (the database refuses
 * changes); the reference number can be corrected, and blank keeps it; the
 * stage has its own stepper.
 */
export const projectEditSchema = z
  .object({
    name: projectFormSchema.shape.name,
    referenceNo: referenceNoField.default(""),
    contractValue: projectFormSchema.shape.contractValue,
    startDate: optionalDate,
    // Imported projects often have no handover date yet.
    targetDate: optionalDate,
    status: z.enum(
      PROJECT_STATUSES.map((status) => status.id) as [
        ProjectStatus,
        ...ProjectStatus[],
      ],
      { message: "Select a valid status" },
    ),
    leadId: z
      .string()
      .trim()
      .refine((value) => value === "" || /^\d+$/.test(value), "Select a person")
      .transform((value) => (value === "" ? null : Number(value))),
    siteLocation: projectFormSchema.shape.siteLocation,
    scopeSummary: projectFormSchema.shape.scopeSummary,
  })
  .refine(
    (data) =>
      !data.startDate || !data.targetDate || data.targetDate >= data.startDate,
    {
      path: ["targetDate"],
      message: "Handover cannot be before the start date",
    },
  );

export type ProjectEditValues = z.output<typeof projectEditSchema>;
