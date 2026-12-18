import { useCallback, useRef, useState } from "react";
import type { z } from "zod";
import {
  errorMessage,
  fieldA11y,
  focusFirstError,
  validateForm,
  type FieldErrors,
} from "./formErrors";

type Values<S extends z.ZodType> = z.input<S> & Record<string, unknown>;

export interface ValidatedForm<S extends z.ZodType> {
  formId: string;
  values: Values<S>;
  errors: FieldErrors;
  saving: boolean;
  saveError: string;
  setField: (name: string, value: unknown) => void;
  /** Props for a text-like input, select or textarea bound to `name`. */
  bind: (name: string) => {
    id: string;
    value: string;
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => void;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
  };
  /**
   * Validates, then calls `onValid` once (no double submit). A rejection from
   * `onValid` is shown as `saveError` and keeps the form open.
   */
  handleSubmit: (
    onValid: (data: z.output<S>) => Promise<void> | void,
  ) => (event?: React.FormEvent) => Promise<void>;
}

export function useValidatedForm<S extends z.ZodType>(
  formId: string,
  schema: S,
  initialValues: Values<S>,
  fallbackError = "Could not save. Please try again.",
): ValidatedForm<S> {
  const [values, setValues] = useState<Values<S>>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const savingRef = useRef(false);

  const setField = useCallback((name: string, value: unknown) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const rest = { ...current };
      delete rest[name];
      return rest;
    });
  }, []);

  const bind = (name: string) => ({
    value: values[name] == null ? "" : String(values[name]),
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => setField(name, event.target.value),
    ...fieldA11y(formId, name, errors),
  });

  const handleSubmit =
    (onValid: (data: z.output<S>) => Promise<void> | void) =>
    async (event?: React.FormEvent) => {
      event?.preventDefault();
      if (savingRef.current) return;
      const result = validateForm(schema, values);
      setErrors(result.errors);
      setSaveError("");
      if (!result.success) {
        focusFirstError(formId, result.errors);
        return;
      }
      savingRef.current = true;
      setSaving(true);
      try {
        await onValid(result.data);
      } catch (cause) {
        setSaveError(errorMessage(cause, fallbackError));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    };

  return {
    formId,
    values,
    errors,
    saving,
    saveError,
    setField,
    bind,
    handleSubmit,
  };
}
