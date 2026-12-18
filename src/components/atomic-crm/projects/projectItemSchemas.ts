import { z } from "zod";
import {
  dateOnly,
  optionalEmail,
  optionalPhone,
  optionalText,
  optionalUrl,
  requiredText,
  todayInput,
} from "../misc/validation/fields";

export const DOCUMENT_CATEGORIES = [
  "permit",
  "drawing",
  "noc",
  "contract",
  "rams",
  "handover",
] as const;

export const DOCUMENT_STATUSES = [
  "pending_submission",
  "under_review",
  "revision_required",
  "approved",
  "expired",
] as const;

const optionalDate = (label: string) =>
  z
    .string()
    .refine(
      (value) => value === "" || dateOnly(label).safeParse(value).success,
      `Enter a valid ${label.toLowerCase()}`,
    );

export const dailyLogSchema = (today = todayInput()) =>
  z.object({
    date: dateOnly("Date").refine(
      (value) => value <= today,
      "A daily log cannot be for a future date",
    ),
    authorName: requiredText("Engineer name", 120),
    workSummary: requiredText("Work executed", 4000),
    manpowerCount: z.coerce
      .number("Manpower must be a number")
      .int("Manpower must be a whole number")
      .min(0, "Manpower cannot be negative")
      .max(2000, "Manpower looks too high"),
    manpowerBreakdown: optionalText("Trades breakdown", 500),
    materialsReceived: optionalText("Materials received", 1000),
    weatherCondition: optionalText("Site condition", 300),
    blockers: optionalText("Blockers", 1000),
  });

export const documentSchema = z
  .object({
    authority: requiredText("Authority", 120),
    category: z.enum(DOCUMENT_CATEGORIES, "Choose a category"),
    title: requiredText("Document title", 200),
    referenceNo: requiredText("Reference number", 80),
    status: z.enum(DOCUMENT_STATUSES, "Choose a status"),
    submissionDate: optionalDate("Submission date"),
    expiryDate: optionalDate("Expiry date"),
    fileUrl: optionalUrl,
    notes: optionalText("Notes", 2000),
  })
  .refine(
    (value) =>
      !value.expiryDate ||
      !value.submissionDate ||
      value.expiryDate >= value.submissionDate,
    {
      path: ["expiryDate"],
      message: "Expiry date cannot be before the submission date",
    },
  )
  .refine(
    (value) => value.status === "pending_submission" || value.submissionDate,
    {
      path: ["submissionDate"],
      message: "Enter the submission date",
    },
  );

export const teamMemberSchema = z
  .object({
    name: requiredText("Name", 120),
    role: requiredText("Role", 120),
    company: optionalText("Company", 160),
    phone: optionalPhone,
    email: optionalEmail,
    isPrimary: z.boolean(),
  })
  .refine((value) => !value.isPrimary || value.phone || value.email, {
    path: ["phone"],
    message: "A primary contact needs a phone number or email",
  });
