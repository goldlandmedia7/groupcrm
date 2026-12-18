import type { z } from "zod";

/** Field path ("line_items.0.quantity") -> first message for that field. */
export type FieldErrors = Record<string, string>;

export type ValidationResult<T> =
  | { success: true; data: T; errors: FieldErrors }
  | { success: false; data?: undefined; errors: FieldErrors };

export const toFieldErrors = (error: z.ZodError): FieldErrors => {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    errors[key] ??= issue.message;
  }
  return errors;
};

export const validateForm = <S extends z.ZodType>(
  schema: S,
  values: unknown,
): ValidationResult<z.output<S>> => {
  const result = schema.safeParse(values);
  return result.success
    ? { success: true, data: result.data, errors: {} }
    : { success: false, errors: toFieldErrors(result.error) };
};

/** DOM id for a field, matching the id given to the input. */
export const fieldId = (formId: string, field: string): string =>
  `${formId}-${field.replace(/\./g, "-")}`;

/** Moves keyboard focus to the first invalid input so people see the problem. */
export const focusFirstError = (formId: string, errors: FieldErrors): void => {
  const first = Object.keys(errors)[0];
  if (!first) return;
  const element = document.getElementById(fieldId(formId, first));
  element?.focus();
  element?.scrollIntoView?.({ block: "center", behavior: "smooth" });
};

/** Readable message from anything a save can throw (PostgREST, Error, string). */
export const errorMessage = (cause: unknown, fallback: string): string => {
  if (cause instanceof Error && cause.message) return cause.message;
  if (typeof cause === "string" && cause) return cause;
  if (cause && typeof cause === "object" && "message" in cause) {
    const message = (cause as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
};

/** id / aria-invalid / aria-describedby props for an input. */
export const fieldA11y = (
  formId: string,
  field: string,
  errors: FieldErrors,
) => ({
  id: fieldId(formId, field),
  "aria-invalid": errors[field] ? true : undefined,
  "aria-describedby": errors[field]
    ? `${fieldId(formId, field)}-error`
    : undefined,
});
