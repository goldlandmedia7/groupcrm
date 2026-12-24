import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useGetIdentity } from "ra-core";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useActiveTenant } from "@/hooks/useTenant";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { getAuthUserId } from "../providers/commons/canAccess";
import {
  cancelAccessRequest,
  listAccessRequests,
  listMyPermissions,
  subscribeToAccessRequests,
  requestAccess,
  type AccessRequest,
} from "./lifecycleApi";
import {
  groupByArea,
  requestedAccessLabel,
  tasksToRequest,
  useAccessTasks,
} from "./accessTasks";
import { permissionName } from "./permissionNames";
import { accessRequestSchema, MAX_TEMPORARY_DAYS } from "./lifecycleSchemas";
import { errorMessage } from "./errorMessage";
import { FieldMessage } from "./OffboardDialog";

type Field = "tenantId" | "permissionKey" | "reason" | "until";
type Errors = Partial<Record<Field, string>>;

const STATUS_LABEL: Record<AccessRequest["status"], string> = {
  pending: "Waiting for a decision",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Cancelled",
};

/** Staff ask for an everyday task they cannot do yet; company admins decide in Users & access. */
export function RequestAccessPage() {
  const { identity } = useGetIdentity();
  const userId = getAuthUserId(identity);
  const { tenant, tenants } = useActiveTenant();
  const companies = tenants.filter((t) => t.tenant_id != null);
  const tasks = useAccessTasks();
  const [held, setHeld] = useState<
    Array<{ tenant_id: number | null; permission_key: string }>
  >([]);
  const [mine, setMine] = useState<AccessRequest[]>([]);
  const [tenantId, setTenantId] = useState(
    String(tenant?.tenant_id ?? companies[0]?.tenant_id ?? ""),
  );
  const [permissionKey, setPermissionKey] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const isLive = isSupabaseBackendAvailable();

  const loadMine = useCallback(async () => {
    if (!userId) return;
    const all = await listAccessRequests();
    setMine(all.filter((r) => r.requester_user_id === userId));
  }, [userId]);

  // The company list can arrive after the first render: pick one then.
  useEffect(() => {
    if (tenantId) return;
    const first = tenant?.tenant_id ?? companies[0]?.tenant_id;
    if (first != null) setTenantId(String(first));
  }, [tenantId, tenant?.tenant_id, companies]);

  // Keep "My requests" current when an administrator decides.
  useEffect(() => {
    if (!isLive) return;
    return subscribeToAccessRequests(() => {
      void loadMine().catch(() => undefined);
    });
  }, [isLive, loadMine]);

  useEffect(() => {
    if (!isLive) return;
    listMyPermissions()
      .then(setHeld)
      .catch(() => setHeld([]));
    loadMine().catch((cause) =>
      setError(errorMessage(cause, "Could not load your requests.")),
    );
  }, [isLive, loadMine]);

  if (!isLive) {
    return (
      <main className="mx-auto max-w-2xl p-6 text-sm text-muted-foreground">
        Access requests need the live CRM backend.
      </main>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = accessRequestSchema().safeParse({
      tenantId,
      permissionKey,
      reason,
      until,
    });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as Field;
        next[key] ??= issue.message;
      }
      setErrors(next);
      document.getElementById(`request-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    setErrors({});
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await requestAccess(parsed.data);
      setNotice("Request sent. Your company administrator has been notified.");
      setPermissionKey("");
      setReason("");
      setUntil("");
      await loadMine();
    } catch (cause) {
      setError(errorMessage(cause, "Could not send the request."));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (requestId: number) => {
    try {
      await cancelAccessRequest(requestId);
      await loadMine();
    } catch (cause) {
      setError(errorMessage(cause, "Could not cancel the request."));
    }
  };

  // Only offer access the person does not already have in that company:
  // asking for something they hold is refused by the server anyway.
  const requestable = tenantId
    ? tasksToRequest(tasks, held, Number(tenantId))
    : [];
  const chosen = tasks.find((task) => task.task_key === permissionKey);

  const field = (name: Field) => ({
    id: `request-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `request-${name}-error` : undefined,
  });

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 md:p-6">
      <header>
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">
          Request access
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask for something you need to do your work, like seeing quotations or
          adding leads. An administrator of that company approves or declines
          it.
        </p>
      </header>
      <form
        onSubmit={submit}
        noValidate
        className="space-y-4 rounded-lg border p-4"
      >
        <div>
          <Label htmlFor="request-tenantId">Company *</Label>
          <select
            {...field("tenantId")}
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
          >
            <option value="">Choose a company</option>
            {companies.map((company) => (
              <option key={company.id} value={company.tenant_id ?? ""}>
                {company.legal_name || company.name}
              </option>
            ))}
          </select>
          <FieldMessage id="request-tenantId-error" message={errors.tenantId} />
        </div>
        <div>
          <Label htmlFor="request-permissionKey">
            What do you need to do? *
          </Label>
          <select
            {...field("permissionKey")}
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={permissionKey}
            onChange={(event) => setPermissionKey(event.target.value)}
          >
            <option value="">Choose what you need</option>
            {groupByArea(requestable).map((group) => (
              <optgroup key={group.area} label={group.area}>
                {group.tasks.map((task) => (
                  <option key={task.task_key} value={task.task_key}>
                    {task.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {chosen && (
            <p className="mt-1 text-xs text-muted-foreground">
              Includes: {chosen.includes.map(permissionName).join(", ")}
            </p>
          )}
          {tenantId && tasks.length > 0 && requestable.length === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              You can already do everything on this list in this company.
            </p>
          )}
          <FieldMessage
            id="request-permissionKey-error"
            message={errors.permissionKey}
          />
        </div>
        <div>
          <Label htmlFor="request-reason">Why do you need it? *</Label>
          <textarea
            {...field("reason")}
            className="mt-1 min-h-24 w-full rounded-md border bg-background p-3 text-sm"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <FieldMessage id="request-reason-error" message={errors.reason} />
        </div>
        <div>
          <Label htmlFor="request-until">Needed until (optional)</Label>
          <input
            {...field("until")}
            type="date"
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={until}
            onChange={(event) => setUntil(event.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            For a one-off task, pick an end date (at most {MAX_TEMPORARY_DAYS}{" "}
            days).
          </p>
          <FieldMessage id="request-until-error" message={errors.until} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send request"}
        </Button>
      </form>
      {mine.length > 0 && (
        <section aria-label="My requests" className="space-y-2">
          <h2 className="text-sm font-medium">My requests</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {mine.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <span>
                  {requestedAccessLabel(request.permission_key, tasks)}
                  {request.decision_note ? ` · ${request.decision_note}` : ""}
                </span>
                <span className="flex items-center gap-2 text-muted-foreground">
                  {STATUS_LABEL[request.status]}
                  {request.status === "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void cancel(request.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
