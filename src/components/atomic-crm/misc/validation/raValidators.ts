import { maxLength, minValue, required } from "ra-core";
import { optionalPhone } from "./fields";

/** ra-core validator: empty, or a phone number (7–15 digits, +971 or local). */
export const phoneNumber = (value: unknown): string | undefined => {
  if (value == null || value === "") return undefined;
  const result = optionalPhone.safeParse(String(value));
  return result.success ? undefined : result.error.issues[0].message;
};

export const PERSON_NAME = [required(), maxLength(80)];
export const SHORT_TEXT = maxLength(200);
export const LONG_TEXT = maxLength(5000);
export const NON_NEGATIVE_AMOUNT = [
  required(),
  minValue(0, "Amount cannot be negative"),
];
