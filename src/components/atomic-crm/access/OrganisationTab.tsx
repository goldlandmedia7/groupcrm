import { useCallback, useEffect, useState } from "react";
import { Building2, LoaderCircle, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { AccessTenant } from "./accessApi";
import { DepartmentDialog } from "./DepartmentDialog";
import {
  loadDepartments,
  loadOrgPeople,
  personName,
  setReporting,
  type Department,
  type OrgPerson,
} from "./orgApi";

interface OrganisationTabProps {
  companies: AccessTenant[];
  defaultTenantId: number;
}

const SELECT_CLASS =
  "h-10 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-60";

export function OrganisationTab({
  companies,
  defaultTenantId,
}: OrganisationTabProps) {
  const [tenantId, setTenantId] = useState(defaultTenantId);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [busy, setBusy] = useState(true);
  const [savingUserId, setSavingUserId] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Department | "new" | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [nextDepartments, nextPeople] = await Promise.all([
        loadDepartments(tenantId),
        loadOrgPeople(tenantId),
      ]);
      setDepartments(nextDepartments);
      setPeople(nextPeople);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load organisation.",
      );
    } finally {
      setBusy(false);
    }
  }, [tenantId]);

  useEffect(() => {
    setBusy(true);
    void load();
  }, [load]);
  useRealtimeSync(() => void load());

  const updatePerson = async (
    person: OrgPerson,
    change: Partial<Pick<OrgPerson, "department_id" | "manager_user_id">>,
  ) => {
    const next = { ...person, ...change };
    setSavingUserId(person.user_id);
    setError("");
    try {
      await setReporting({
        tenantId,
        userId: person.user_id,
        departmentId: next.department_id,
        managerUserId: next.manager_user_id,
      });
      setPeople((current) =>
        current.map((item) => (item.user_id === person.user_id ? next : item)),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update the reporting line.",
      );
    } finally {
      setSavingUserId("");
    }
  };

  const nameOf = (userId: string | null) => {
    const person = people.find((item) => item.user_id === userId);
    return person ? personName(person) : null;
  };
  const activeDepartments = departments.filter((item) => item.is_active);

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="sm:w-72">
          <label className="text-sm font-medium" htmlFor="org-company">
            Company
          </label>
          <select
            id="org-company"
            className={`mt-1 ${SELECT_CLASS}`}
            value={tenantId}
            onChange={(event) => setTenantId(Number(event.target.value))}
          >
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </div>
        <p className="max-w-xl text-sm text-muted-foreground">
          Reporting lines decide what people see when their role uses the
          &ldquo;Own + team&rdquo; or &ldquo;Department&rdquo; scope. Managers
          see their direct and indirect reports.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {busy ? (
        <div className="flex justify-center p-10">
          <LoaderCircle className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Departments</h2>
              <Button
                size="sm"
                className="h-10 sm:h-8"
                onClick={() => setEditing("new")}
              >
                <Plus className="mr-1 size-4" /> Add department
              </Button>
            </div>
            {departments.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {departments.map((department) => (
                  <article
                    key={department.id}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3"
                  >
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-medium">
                        {department.name}
                        {!department.is_active && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            (inactive)
                          </span>
                        )}
                      </h3>
                      <p className="truncate text-xs text-muted-foreground">
                        Head: {nameOf(department.head_user_id) ?? "not set"} ·{" "}
                        {
                          people.filter(
                            (person) => person.department_id === department.id,
                          ).length
                        }{" "}
                        people
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      className="size-10 shrink-0 p-0 sm:size-8"
                      aria-label={`Edit ${department.name}`}
                      onClick={() => setEditing(department)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                <Building2 className="size-4" /> No departments yet. Add one to
                group people, e.g. Sales or Site engineering.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-medium">People and reporting lines</h2>
            {people.length ? (
              <div className="divide-y rounded-lg border">
                {people.map((person) => {
                  const saving = savingUserId === person.user_id;
                  return (
                    <div
                      key={person.user_id}
                      className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_14rem_14rem] sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {personName(person)}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {person.role_label ?? "No role"} · {person.email}
                        </p>
                      </div>
                      <select
                        aria-label={`Department of ${personName(person)}`}
                        className={SELECT_CLASS}
                        disabled={saving}
                        value={person.department_id ?? ""}
                        onChange={(event) =>
                          void updatePerson(person, {
                            department_id: event.target.value
                              ? Number(event.target.value)
                              : null,
                          })
                        }
                      >
                        <option value="">No department</option>
                        {activeDepartments.map((department) => (
                          <option key={department.id} value={department.id}>
                            {department.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Manager of ${personName(person)}`}
                        className={SELECT_CLASS}
                        disabled={saving}
                        value={person.manager_user_id ?? ""}
                        onChange={(event) =>
                          void updatePerson(person, {
                            manager_user_id: event.target.value || null,
                          })
                        }
                      >
                        <option value="">No manager</option>
                        {people
                          .filter((item) => item.user_id !== person.user_id)
                          .map((item) => (
                            <option key={item.user_id} value={item.user_id}>
                              {personName(item)}
                            </option>
                          ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No active people in this company yet.
              </p>
            )}
          </div>
        </>
      )}

      {editing && (
        <DepartmentDialog
          tenantId={tenantId}
          department={editing === "new" ? null : editing}
          people={people}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </section>
  );
}
