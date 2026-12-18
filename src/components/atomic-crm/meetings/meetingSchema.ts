import { z } from "zod";
import { optionalText, requiredText } from "../misc/validation/fields";

/** Allowed lateness when scheduling "now" (clock skew, slow typing). */
const PAST_GRACE_MS = 5 * 60 * 1000;

export const meetingSchema = (now: Date = new Date()) =>
  z
    .object({
      title: requiredText("Meeting title", 160),
      kind: z.string(),
      start: z
        .string()
        .refine(
          (value) => !Number.isNaN(new Date(value).valueOf()),
          "Choose a valid date and time",
        ),
      duration: z.coerce
        .number("Duration must be a number")
        .int()
        .min(5, "A meeting lasts at least 5 minutes")
        .max(480, "A meeting can last at most 8 hours"),
      agenda: optionalText("Agenda", 2000),
    })
    .refine(
      (value) =>
        value.kind === "instant" ||
        new Date(value.start).getTime() >= now.getTime() - PAST_GRACE_MS,
      { path: ["start"], message: "Choose a time in the future" },
    );
