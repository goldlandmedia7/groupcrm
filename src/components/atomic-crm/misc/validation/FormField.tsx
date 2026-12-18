import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FieldError } from "./FieldError";
import { fieldId, type FieldErrors } from "./formErrors";

interface FormFieldProps {
  form: { formId: string; errors: FieldErrors };
  name: string;
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Label, control and the field's error message, wired for screen readers. */
export function FormField({
  form,
  name,
  label,
  required,
  hint,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={cn("space-y-1", className)}>
      <label
        htmlFor={fieldId(form.formId, name)}
        className="flex items-center gap-1 font-semibold text-muted-foreground"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !form.errors[name] && (
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      )}
      <FieldError formId={form.formId} field={name} errors={form.errors} />
    </div>
  );
}

/** Banner for a save the server refused. */
export function SaveError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
    >
      {message}
    </p>
  );
}
