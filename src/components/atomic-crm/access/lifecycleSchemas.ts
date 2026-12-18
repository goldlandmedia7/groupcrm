import { z } from "zod";

/** Longest temporary grant; the database enforces the same limit. */
export const MAX_TEMPORARY_DAYS = 180;
/** A company is due an access review this many days after the last one. */
export const REVIEW_INTERVAL_DAYS = 90;
/** Temporary access shows "Ends soon" this many days before it ends. */
export const EXPIRING_SOON_DAYS = 7;

const DAY_MS = 86_400_000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Access granted "until 20 Jan" lasts to the end of that day, Gulf time. */
export const endOfGulfDay = (date: string): string => `${date}T23:59:59+04:00`;

/** The calendar date (Gulf time) of an end-of-day timestamp, for date inputs. */
export const toGulfDate = (iso: string): string =>
  new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

/** Optional end date: blank means permanent. */
export const accessEndDate = (now: Date = new Date()) =>
  z
    .string()
    .trim()
    .refine((value) => value === "" || DATE_ONLY.test(value), {
      message: "Choose a valid date",
    })
    .refine(
      (value) =>
        value === "" || new Date(endOfGulfDay(value)).getTime() > now.getTime(),
      { message: "The end date must be in the future" },
    )
    .refine(
      (value) =>
        value === "" ||
        new Date(endOfGulfDay(value)).getTime() <=
          now.getTime() + MAX_TEMPORARY_DAYS * DAY_MS,
      {
        message: `Temporary access can last at most ${MAX_TEMPORARY_DAYS} days`,
      },
    )
    .transform((value) => (value === "" ? null : endOfGulfDay(value)));

/** Temporary access requires an end date; permanent access sends null. */
export const temporaryAccessSchema = (now: Date = new Date()) =>
  z
    .object({ isTemporary: z.boolean(), endDate: z.string() })
    .superRefine((value, ctx) => {
      if (value.isTemporary && !value.endDate.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: "Choose when the temporary access ends",
        });
      }
    })
    .transform((value, ctx) => {
      if (!value.isTemporary) return null;
      const parsed = accessEndDate(now).safeParse(value.endDate);
      if (!parsed.success) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: parsed.error.issues[0].message,
        });
        return z.NEVER;
      }
      return parsed.data;
    });

export const offboardSchema = (fullName: string) =>
  z.object({
    handoverTo: z.string().uuid("Choose who takes over the work"),
    reason: z
      .string()
      .trim()
      .min(5, "Give a reason (at least 5 characters)")
      .max(500, "Keep the reason under 500 characters"),
    confirmName: z
      .string()
      .trim()
      .refine(
        (value) => value.toLowerCase() === fullName.trim().toLowerCase(),
        { message: `Type ${fullName.trim()} to confirm` },
      ),
  });

export const accessRequestSchema = (now: Date = new Date()) =>
  z.object({
    tenantId: z.coerce.number().int().min(1, "Choose the company").max(3),
    permissionKey: z.string().min(1, "Choose the access you need"),
    reason: z
      .string()
      .trim()
      .min(5, "Say why you need it (at least 5 characters)")
      .max(500, "Keep the reason under 500 characters"),
    until: accessEndDate(now),
  });

export const requestDecisionSchema = (now: Date = new Date()) =>
  z
    .object({
      approve: z.boolean(),
      note: z.string().trim().max(500, "Keep the note under 500 characters"),
      until: accessEndDate(now),
    })
    .refine((value) => value.approve || value.note.length >= 3, {
      path: ["note"],
      message: "Explain why the request is declined",
    });

export const reviewRevokeNote = z
  .string()
  .trim()
  .min(3, "Say why the access is revoked")
  .max(500, "Keep the note under 500 characters");

/** True when a company was never reviewed or the last review is over 90 days old. */
export const isReviewDue = (
  lastCompletedAt: string | null | undefined,
  now: Date = new Date(),
): boolean =>
  !lastCompletedAt ||
  now.getTime() - new Date(lastCompletedAt).getTime() >
    REVIEW_INTERVAL_DAYS * DAY_MS;

export type MembershipState =
  | { kind: "active" }
  | { kind: "temporary"; until: string; endsSoon: boolean }
  | { kind: "scheduled"; from: string }
  | { kind: "ended" };

/** How a membership should be labelled, from its status and dates. */
export const membershipState = (
  membership: {
    status?: string;
    effective_from?: string | null;
    effective_to?: string | null;
  },
  now: Date = new Date(),
): MembershipState => {
  const to = membership.effective_to
    ? new Date(membership.effective_to).getTime()
    : null;
  const from = membership.effective_from
    ? new Date(membership.effective_from).getTime()
    : null;
  if (
    (membership.status && membership.status !== "active") ||
    (to !== null && to <= now.getTime())
  ) {
    return { kind: "ended" };
  }
  if (from !== null && from > now.getTime()) {
    return { kind: "scheduled", from: membership.effective_from as string };
  }
  if (to !== null) {
    return {
      kind: "temporary",
      until: membership.effective_to as string,
      endsSoon: to - now.getTime() <= EXPIRING_SOON_DAYS * DAY_MS,
    };
  }
  return { kind: "active" };
};
