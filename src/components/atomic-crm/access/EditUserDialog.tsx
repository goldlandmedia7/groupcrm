import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { userDetailsSchema } from "./accessSchemas";
import { invokeAccess, type UserRow } from "./accessApi";
import { Modal, ModalActions } from "./AccessModal";
import { errorMessage } from "../misc/validation/formErrors";

const FIELDS = [
  { key: "first_name", label: "First name", required: true },
  { key: "last_name", label: "Last name", required: true },
  { key: "phone", label: "Phone", required: false },
  { key: "employee_code", label: "Employee code", required: false },
  { key: "designation", label: "Designation", required: false },
  { key: "department", label: "Department", required: false },
] as const;

type DetailKey = (typeof FIELDS)[number]["key"];

interface EditUserDialogProps {
  user: UserRow;
  onClose: () => void;
  onSaved: () => void;
}

/** Edits a user's profile details. Email, role and companies are managed elsewhere. */
export function EditUserDialog({
  user,
  onClose,
  onSaved,
}: EditUserDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<Record<DetailKey, string>>({
    first_name: user.first_name ?? "",
    last_name: user.last_name ?? "",
    phone: user.phone ?? "",
    employee_code: user.employee_code ?? "",
    designation: user.designation ?? "",
    department: user.department ?? "",
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = userDetailsSchema.parse({
        ...form,
        user_id: user.user_id,
      });
      await invokeAccess("update_user_details", payload);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the user's details."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Edit ${user.first_name} ${user.last_name}`} close={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Sign-in email: <span className="font-medium">{user.email}</span>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(({ key, label, required }) => (
            <div key={key}>
              <Label htmlFor={`edit-user-${key}`}>
                {label}
                {required ? " *" : ""}
              </Label>
              <Input
                id={`edit-user-${key}`}
                required={required}
                value={form[key]}
                onChange={(event) =>
                  setForm({ ...form, [key]: event.target.value })
                }
              />
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Save details"
        />
      </form>
    </Modal>
  );
}
