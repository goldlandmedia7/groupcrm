import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal, ModalActions } from "./AccessModal";
import type { AccessTenant, UserRow } from "./accessApi";
import {
  decideAccessRequest,
  listAccessRequests,
  subscribeToAccessRequests,
  type AccessRequest,
} from "./lifecycleApi";
import { requestedAccessLabel, useAccessTasks } from "./accessTasks";
import { permissionName } from "./permissionNames";
import { requestDecisionSchema, toGulfDate } from "./lifecycleSchemas";
import { errorMessage } from "./errorMessage";
import { FieldMessage } from "./OffboardDialog";

const formatDate = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

export function RequestsTab({
  users,
  companies,
  actorUserId,
  onChanged,
}: {
  users: UserRow[];
  companies: AccessTenant[];
  actorUserId: string;
  onChanged: (message: string) => void;
}) {
  const tasks = useAccessTasks();
  const [requests, setRequests] = useState<AccessRequest[] | null>(null);
  const [error, setError] = useState("");
  const [deciding, setDeciding] = useState<{
    request: AccessRequest;
    approve: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setRequests(await listAccessRequests());
    } catch (cause) {
      setError(errorMessage(cause, "Could not load access requests."));
      setRequests([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // New requests appear without reloading the page.
  useEffect(() => subscribeToAccessRequests(() => void load()), [load]);

  const nameOf = (userId: string | null) => {
    const user = users.find((u) => u.user_id === userId);
    return user ? `${user.first_name} ${user.last_name}` : "A colleague";
  };
  const companyOf = (tenantId: number) =>
    companies.find((c) => c.id === tenantId)?.name ?? `Company ${tenantId}`;

  const pending = (requests ?? []).filter(
    (r) => r.status === "pending" && r.requester_user_id !== actorUserId,
  );
  const history = (requests ?? []).filter((r) => !pending.includes(r));

  return (
    <section className="space-y-4" aria-label="Access requests">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <h2 className="text-sm font-medium">Waiting for a decision</h2>
      {requests === null ? (
        <p className="text-sm text-muted-foreground">Loading requests…</p>
      ) : pending.length ? (
        pending.map((request) => (
          <article key={request.id} className="rounded-lg border p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  {nameOf(request.requester_user_id)} ·{" "}
                  {requestedAccessLabel(request.permission_key, tasks)}
                </p>
                <p className="text-muted-foreground">
                  {companyOf(request.tenant_id)}
                  {request.requested_until
                    ? ` · until ${formatDate(request.requested_until)}`
                    : " · no end date asked"}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words">
                  {request.reason}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  onClick={() => setDeciding({ request, approve: true })}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDeciding({ request, approve: false })}
                >
                  Decline
                </Button>
              </div>
            </div>
          </article>
        ))
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No requests are waiting.
        </p>
      )}
      {history.length > 0 && (
        <>
          <h2 className="pt-2 text-sm font-medium">Recent decisions</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {history.slice(0, 30).map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap justify-between gap-2 p-3"
              >
                <span>
                  {nameOf(request.requester_user_id)} ·{" "}
                  {requestedAccessLabel(request.permission_key, tasks)} ·{" "}
                  {companyOf(request.tenant_id)}
                </span>
                <span className="capitalize text-muted-foreground">
                  {request.status === "rejected" ? "declined" : request.status}
                  {request.granted_until
                    ? ` until ${formatDate(request.granted_until)}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {deciding && (
        <DecisionDialog
          request={deciding.request}
          approve={deciding.approve}
          requesterName={nameOf(deciding.request.requester_user_id)}
          onClose={() => setDeciding(null)}
          onDone={(message) => {
            setDeciding(null);
            onChanged(message);
            void load();
          }}
        />
      )}
    </section>
  );
}

function DecisionDialog({
  request,
  approve,
  requesterName,
  onClose,
  onDone,
}: {
  request: AccessRequest;
  approve: boolean;
  requesterName: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const tasks = useAccessTasks();
  const task = tasks.find((t) => t.task_key === request.permission_key);
  const [note, setNote] = useState("");
  const [until, setUntil] = useState(
    request.requested_until ? toGulfDate(request.requested_until) : "",
  );
  const [errors, setErrors] = useState<{ note?: string; until?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = requestDecisionSchema().safeParse({ approve, note, until });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof errors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    setError("");
    try {
      await decideAccessRequest({
        requestId: request.id,
        approve,
        note: parsed.data.note,
        grantedUntil: approve ? parsed.data.until : null,
      });
      onDone(
        approve
          ? `Access granted to ${requesterName}.`
          : `Request from ${requesterName} declined.`,
      );
    } catch (cause) {
      setError(errorMessage(cause, "Could not save the decision."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${approve ? "Approve" : "Decline"}: ${requestedAccessLabel(request.permission_key, tasks)}`}
      close={onClose}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {approve && task && (
          <p className="text-sm text-muted-foreground">
            Approving gives {requesterName}:{" "}
            {task.includes.map(permissionName).join(", ")}.
          </p>
        )}
        {approve && (
          <div>
            <Label htmlFor="decision-until">Access ends on</Label>
            <input
              id="decision-until"
              type="date"
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={until}
              aria-invalid={errors.until ? true : undefined}
              aria-describedby={
                errors.until ? "decision-until-error" : "decision-until-hint"
              }
              onChange={(event) => setUntil(event.target.value)}
            />
            <p
              id="decision-until-hint"
              className="mt-1 text-xs text-muted-foreground"
            >
              Leave blank to keep the access until someone removes it.
            </p>
            <FieldMessage id="decision-until-error" message={errors.until} />
          </div>
        )}
        <div>
          <Label htmlFor="decision-note">
            {approve ? "Note (optional)" : "Reason for declining *"}
          </Label>
          <textarea
            id="decision-note"
            className="mt-1 min-h-20 w-full rounded-md border bg-background p-3 text-sm"
            maxLength={500}
            value={note}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? "decision-note-error" : undefined}
            onChange={(event) => setNote(event.target.value)}
          />
          <FieldMessage id="decision-note-error" message={errors.note} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel={approve ? "Grant access" : "Decline request"}
        />
      </form>
    </Modal>
  );
}
