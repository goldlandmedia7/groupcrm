import { ZodError } from "zod";
import { friendlyErrorMessage } from "@/lib/friendlyError";

/** A readable message from a failed save: server reason, first zod issue, or fallback. */
export const errorMessage = (cause: unknown, fallback: string): string => {
  if (cause instanceof ZodError) return cause.issues[0]?.message ?? fallback;
  if (cause instanceof Error && cause.message)
    return friendlyErrorMessage(cause.message);
  return fallback;
};
