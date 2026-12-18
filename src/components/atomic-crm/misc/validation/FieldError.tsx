import { fieldId, type FieldErrors } from "./formErrors";

interface FieldErrorProps {
  formId: string;
  field: string;
  errors: FieldErrors;
}

/** Message shown under an input; pair the input with `fieldA11y`. */
export function FieldError({ formId, field, errors }: FieldErrorProps) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p
      id={`${fieldId(formId, field)}-error`}
      role="alert"
      className="mt-1 text-xs font-medium text-destructive"
    >
      {message}
    </p>
  );
}
