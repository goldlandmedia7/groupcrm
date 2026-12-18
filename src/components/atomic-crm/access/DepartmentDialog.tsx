import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal, ModalActions } from "./AccessModal";
import {
  personName,
  saveDepartment,
  type Department,
  type OrgPerson,
} from "./orgApi";

export function DepartmentDialog({
  tenantId,
  department,
  people,
  onClose,
  onSaved,
}: {
  tenantId: number;
  department: Department | null;
  people: OrgPerson[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(department?.name ?? "");
  const [headUserId, setHeadUserId] = useState(department?.head_user_id ?? "");
  const [isActive, setIsActive] = useState(department?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Enter a department name (at least 2 characters).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveDepartment({
        tenantId,
        departmentId: department?.id ?? null,
        name: trimmed,
        headUserId: headUserId || null,
        isActive,
      });
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save department.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={department ? `Edit ${department.name}` : "Add department"}
      close={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="department-name">Department name</Label>
          <Input
            id="department-name"
            className="mt-1 h-11 text-base sm:h-10 sm:text-sm"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Sales, Site engineering, Design"
          />
        </div>
        <div>
          <Label htmlFor="department-head">Department head</Label>
          <select
            id="department-head"
            className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm sm:h-10"
            value={headUserId}
            onChange={(event) => setHeadUserId(event.target.value)}
          >
            <option value="">No head yet</option>
            {people.map((person) => (
              <option key={person.user_id} value={person.user_id}>
                {personName(person)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Heads see the records of everyone in the department when their role
            uses the Department scope.
          </p>
        </div>
        {department && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            Active
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Save department"
        />
      </form>
    </Modal>
  );
}
