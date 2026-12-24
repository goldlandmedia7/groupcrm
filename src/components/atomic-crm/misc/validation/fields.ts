import { z } from "zod";

/** Largest amount any money field accepts (AED). Guards against typos. */
export const MAX_AMOUNT = 1_000_000_000;

export const requiredText = (label: string, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`);

export const optionalText = (label: string, max = 2000) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`);

export const optionalEmail = z
  .string()
  .trim()
  .max(254, "Email is too long")
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Enter a valid email address",
  );

export const requiredEmail = z
  .string()
  .trim()
  .min(1, "Email is required")
  .pipe(z.email("Enter a valid email address"));

/** Digits only, keeping a leading +. "+971 50 123 4567" -> "+971501234567". */
export const normalizePhone = (value: string): string => {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  return trimmed.startsWith("+") ? `+${digits}` : digits;
};

/** International (+971 …) or local (050 …) numbers, 7–15 digits. */
export const optionalPhone = z
  .string()
  .trim()
  .refine((value) => {
    const digits = value.replace(/\D/g, "");
    // A bare country code such as "+971 " counts as empty.
    if (digits === "" || /^\+?\s*971\s*$/.test(value)) return true;
    return (
      /^\+?[\d\s()-]+$/.test(value) && digits.length >= 7 && digits.length <= 15
    );
  }, "Enter a valid phone number, e.g. +971 50 123 4567")
  .transform((value) =>
    /^\+?\s*971\s*$/.test(value) ? "" : normalizePhone(value),
  );

export const isDateOnly = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
};

export const dateOnly = (label: string) =>
  z.string().refine(isDateOnly, `Enter a valid ${label.toLowerCase()}`);

/** Today's calendar date in the browser's time zone, as YYYY-MM-DD. */
export const todayInput = (now: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const addDaysInput = (days: number, from: Date = new Date()): string => {
  const next = new Date(from);
  next.setDate(next.getDate() + days);
  return todayInput(next);
};

interface AmountOptions {
  /** Allow exactly zero (default true). */
  allowZero?: boolean;
  max?: number;
}

/** Money in AED: a number or numeric text, at most 2 decimals. */
export const amount = (label: string, options: AmountOptions = {}) => {
  const { allowZero = true, max = MAX_AMOUNT } = options;
  return z
    .union([z.number(), z.string().trim()])
    .refine(
      (value) => value !== "" && Number.isFinite(Number(value)),
      `${label} must be a number`,
    )
    .transform((value) => Number(value))
    .refine(
      (value) => (allowZero ? value >= 0 : value > 0),
      allowZero
        ? `${label} cannot be negative`
        : `${label} must be more than 0`,
    )
    .refine(
      (value) => value <= max,
      `${label} cannot be more than ${max.toLocaleString("en-AE")}`,
    )
    .refine(
      (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6,
      `${label} can have at most 2 decimal places`,
    );
};

export const optionalUrl = z
  .string()
  .trim()
  .max(2048, "Link is too long")
  .refine((value) => {
    if (value === "") return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter a full link starting with https://");

/**
 * A document number typed in by hand, such as a quotation number
 * (GLE-412-NOV-2026) or a project reference (GLP-04-JAN-2026). Empty means
 * the system numbers it. Matches the database rule.
 */
export const DOCUMENT_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/;

export const optionalDocumentNumber = (label: string) =>
  z
    .string()
    .trim()
    .max(40, `The ${label} can be at most 40 characters`)
    .refine(
      (value) => value === "" || DOCUMENT_NUMBER_PATTERN.test(value),
      "Use letters, numbers, spaces, dashes, dots or slashes",
    );
