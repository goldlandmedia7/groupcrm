import { z } from "zod";
import { PROJECT_STAGES } from "./projectStages";

const dateOnly = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
}, "Enter a valid completion date");

export const projectFormSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(160),
  tenantId: z.coerce.number().int().min(1).max(3),
  stageId: z
    .string()
    .refine(
      (value) => PROJECT_STAGES.some((stage) => stage.id === value),
      "Select a valid project stage",
    ),
  contractValue: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" || (Number.isFinite(Number(value)) && Number(value) >= 0),
      "Enter a non-negative contract value",
    )
    .transform((value) => (value === "" ? 0 : Number(value))),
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
