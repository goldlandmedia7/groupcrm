import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeCheck,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabaseClient } from "../providers/supabase/supabase";
import {
  accessRoleSchema,
  inviteUserAccessSchema,
  userAccessAssignmentSchema,
  userAccessOverrideSchema,
} from "./accessSchemas";

type AccessTab = "users" | "roles" | "audit";
type UserRow = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  status: string;
  administrator: boolean;
  phone?: string;
  designation?: string;
  memberships: Array<{
    tenant_id: number;
    is_default: boolean;
    access_role_id: number;
    access_role?: { label: string; role_key?: string };
  }>;
};
type AccessRole = {
  id: number;
  role_key: string;
  label: string;
  description: string;
  tenant_id: number | null;
  is_system: boolean;
  permissions: Array<{
    permission_key: string;
    allowed: boolean;
    data_scope: string;
  }>;
};
type AccessTenant = { id: number; name: string };

const tenants = [
  { id: 1, name: "Goldland Contracting LLC" },
  { id: 2, name: "Abbadi Tech" },
  { id: 3, name: "Casavera" },
];
const scopeValues = ["tenant"];

async function invokeAccess<T>(
  action: string,
  payload: Record<string, unknown> = {},
) {
  const { data: sessionData } = await getSupabaseClient().auth.getSession();
  const headers: Record<string, string> = {};
  if (sessionData?.session?.access_token) {
    headers.Authorization = `Bearer ${sessionData.session.access_token}`;
  }
  const { data, error } = await getSupabaseClient().functions.invoke(
    "user-access",
    { body: { action, ...payload }, headers },
  );
  if (error)
    throw new Error(error.message || "Access management request failed");
  if (data?.error) throw new Error(data.message || data.error);
  return data as T;
}

export function UserAccessPage() {
  const [tab, setTab] = useState<AccessTab>("users");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<AccessRole[]>([]);
  const [permissions, setPermissions] = useState<
    Array<{
      permission_key: string;
      module: string;
      action: string;
      description: string;
    }>
  >([]);
  const [audit, setAudit] = useState<
    Array<{
      id: number;
      action: string;
      created_at: string;
      target_user_id?: string;
      details: Record<string, unknown>;
    }>
  >([]);
  const [auditFilter, setAuditFilter] = useState<"all" | "access" | "meeting">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [roleDraft, setRoleDraft] = useState<AccessRole | null>(null);
  const [assignmentUser, setAssignmentUser] = useState<UserRow | null>(null);
  const [overrideUser, setOverrideUser] = useState<UserRow | null>(null);
  const [operatingCompanies, setOperatingCompanies] =
    useState<AccessTenant[]>(tenants);
  const [defaultTenantId, setDefaultTenantId] = useState(1);
  const [canManageRoles, setCanManageRoles] = useState(false);
  const [actorUserId, setActorUserId] = useState("");
  const [statusSavingUserId, setStatusSavingUserId] = useState("");

  useEffect(() => {
    void invokeAccess<{
      actor_user_id: string;
      tenants: AccessTenant[];
      default_tenant_id: number | null;
      can_manage_roles: boolean;
    }>("context")
      .then((context) => {
        setActorUserId(context.actor_user_id);
        if (context.tenants.length) setOperatingCompanies(context.tenants);
        if (context.default_tenant_id)
          setDefaultTenantId(context.default_tenant_id);
        setCanManageRoles(context.can_manage_roles);
      })
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load access context.",
        ),
      );
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      if (tab === "users") {
        const [result, roleResult] = await Promise.all([
          invokeAccess<{ data: UserRow[] }>("list_users", { search: query }),
          invokeAccess<{
            roles: AccessRole[];
            permissions: typeof permissions;
          }>("list_roles"),
        ]);
        setUsers(result.data || []);
        setRoles(roleResult.roles || []);
        setPermissions(roleResult.permissions || []);
      } else if (tab === "roles") {
        const result = await invokeAccess<{
          roles: AccessRole[];
          permissions: typeof permissions;
        }>("list_roles");
        setRoles(result.roles || []);
        setPermissions(result.permissions || []);
      } else {
        const result = await invokeAccess<{ data: typeof audit }>("list_audit");
        setAudit(result.data || []);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load access data.",
      );
    } finally {
      setBusy(false);
    }
  }, [tab, query]);

  const updateUserStatus = async (user: UserRow) => {
    const nextStatus = user.status === "active" ? "suspended" : "active";
    setStatusSavingUserId(user.user_id);
    setError("");
    try {
      await invokeAccess("set_user_status", {
        user_id: user.user_id,
        status: nextStatus,
      });
      setNotice(
        nextStatus === "active" ? "User reactivated." : "User suspended.",
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update account status.",
      );
    } finally {
      setStatusSavingUserId("");
    }
  };
  useEffect(() => {
    void load();
  }, [load]);

  const tabs = useMemo(
    () => [
      { id: "users" as const, label: "Users", icon: Users },
      { id: "roles" as const, label: "Roles & permissions", icon: Shield },
      { id: "audit" as const, label: "Audit log", icon: KeyRound },
    ],
    [],
  );
  const visibleAudit = audit.filter((event) =>
    auditFilter === "all"
      ? true
      : auditFilter === "meeting"
        ? event.action.startsWith("meeting.")
        : !event.action.startsWith("meeting."),
  );

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-muted-foreground">Administration</p>
          <h1 className="text-2xl font-semibold">Users & access</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage team accounts, company membership, and permission roles.
          </p>
        </div>
        {tab === "users" && (
          <Button
            onClick={() => {
              setNotice("");
              setShowInvite(true);
            }}
          >
            <Plus className="mr-2 size-4" /> Invite user
          </Button>
        )}
      </header>
      <nav
        className="flex gap-2 overflow-x-auto border-b"
        aria-label="Access management sections"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm ${tab === id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground"}`}
            aria-current={tab === id ? "page" : undefined}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm"
        >
          {notice}
        </p>
      )}
      {tab === "users" && (
        <section className="space-y-4">
          <div className="flex gap-2">
            <div className="relative max-w-md flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name or email"
                aria-label="Search users"
              />
            </div>
            <Button
              variant="outline"
              onClick={() => void load()}
              aria-label="Refresh users"
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
          {busy ? (
            <Loading />
          ) : users.length ? (
            <div className="grid gap-3">
              {users.map((user) => (
                <article
                  key={user.user_id}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <h2 className="truncate font-medium">
                      {user.first_name} {user.last_name}
                    </h2>
                    <p className="truncate text-sm text-muted-foreground">
                      {user.email}
                      {user.designation ? ` · ${user.designation}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {user.memberships.map((membership) => (
                        <span
                          key={membership.tenant_id}
                          className="rounded-full bg-muted px-2.5 py-1 text-xs"
                        >
                          {operatingCompanies.find(
                            (tenant) => tenant.id === membership.tenant_id,
                          )?.name || `Company ${membership.tenant_id}`}{" "}
                          · {membership.access_role?.label || "No role"}
                          {membership.is_default ? " · Default" : ""}
                        </span>
                      ))}
                      <span className="rounded-full border px-2.5 py-1 text-xs capitalize">
                        {user.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAssignmentUser(user)}
                    >
                      Manage access
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={
                        user.user_id === actorUserId ||
                        user.administrator ||
                        user.memberships.some(
                          (membership) =>
                            membership.access_role?.role_key === "super_admin",
                        )
                      }
                      onClick={() => setOverrideUser(user)}
                    >
                      Exception
                    </Button>
                    {user.user_id !== actorUserId && (
                      <Button
                        size="sm"
                        variant={
                          user.status === "active" ? "destructive" : "outline"
                        }
                        disabled={statusSavingUserId === user.user_id}
                        onClick={() => void updateUserStatus(user)}
                      >
                        {statusSavingUserId === user.user_id && (
                          <LoaderCircle className="mr-2 size-4 animate-spin" />
                        )}
                        {user.status === "active" ? "Suspend" : "Reactivate"}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="No users found"
              text="Invite a team member or change the search."
            />
          )}
        </section>
      )}
      {tab === "roles" && (
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-medium">Role catalog</h2>
              <p className="text-sm text-muted-foreground">
                System roles are protected. Custom roles are scoped to an
                operating company.
              </p>
            </div>
            {canManageRoles && (
              <Button
                onClick={() =>
                  setRoleDraft({
                    id: 0,
                    role_key: "",
                    label: "",
                    description: "",
                    tenant_id: defaultTenantId,
                    is_system: false,
                    permissions: [],
                  })
                }
              >
                <Plus className="mr-2 size-4" /> Create role
              </Button>
            )}
          </div>
          {busy ? (
            <Loading />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {roles.map((role) => (
                <article
                  key={role.id}
                  className="rounded-lg border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-medium">{role.label}</h3>
                      <p className="text-sm text-muted-foreground">
                        {role.description || role.role_key}
                      </p>
                    </div>
                    <span className="rounded-full bg-muted px-2 py-1 text-xs">
                      {role.is_system
                        ? "System"
                        : operatingCompanies.find(
                            (tenant) => tenant.id === role.tenant_id,
                          )?.name}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {
                      role.permissions.filter(
                        (permission) => permission.allowed,
                      ).length
                    }{" "}
                    permissions granted
                  </p>
                  <Button
                    className="mt-3"
                    size="sm"
                    variant="outline"
                    disabled={role.is_system || !canManageRoles}
                    onClick={() => setRoleDraft(role)}
                  >
                    Edit permissions
                  </Button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {tab === "audit" && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(["all", "access", "meeting"] as const).map((filter) => (
              <Button
                key={filter}
                type="button"
                size="sm"
                variant={auditFilter === filter ? "default" : "outline"}
                onClick={() => setAuditFilter(filter)}
              >
                {filter === "all"
                  ? "All events"
                  : filter === "meeting"
                    ? "Meeting events"
                    : "Access events"}
              </Button>
            ))}
          </div>
          {busy ? (
            <Loading />
          ) : visibleAudit.length ? (
            visibleAudit.map((event) => (
              <article key={event.id} className="rounded-lg border p-4">
                <div className="flex flex-col justify-between gap-1 sm:flex-row">
                  <strong className="text-sm">
                    {event.action.replaceAll(".", " · ")}
                  </strong>
                  <time className="text-xs text-muted-foreground">
                    {new Date(event.created_at).toLocaleString()}
                  </time>
                </div>
                <p className="mt-1 break-all text-xs text-muted-foreground">
                  {event.target_user_id
                    ? `User ${event.target_user_id} · `
                    : ""}
                  {JSON.stringify(event.details)}
                </p>
              </article>
            ))
          ) : (
            <Empty
              title={
                auditFilter === "meeting"
                  ? "No meeting events yet"
                  : "No access changes yet"
              }
              text="User, role, and override changes will appear here."
            />
          )}
        </section>
      )}

      {showInvite && (
        <InviteDialog
          roles={roles}
          tenants={operatingCompanies}
          defaultTenantId={defaultTenantId}
          onClose={() => setShowInvite(false)}
          onSaved={(message) => {
            setShowInvite(false);
            setNotice(message);
            void load();
          }}
        />
      )}
      {roleDraft && (
        <RoleDialog
          role={roleDraft}
          permissions={permissions}
          tenants={operatingCompanies}
          onClose={() => setRoleDraft(null)}
          onSaved={() => {
            setRoleDraft(null);
            setNotice("Role permissions saved.");
            void load();
          }}
        />
      )}
      {assignmentUser && (
        <AssignmentDialog
          user={assignmentUser}
          roles={roles.length ? roles : []}
          tenants={operatingCompanies}
          onLoadRoles={async () => {
            const result = await invokeAccess<{
              roles: AccessRole[];
              permissions: typeof permissions;
            }>("list_roles");
            setRoles(result.roles);
            return result.roles;
          }}
          onClose={() => setAssignmentUser(null)}
          onSaved={() => {
            setAssignmentUser(null);
            setNotice("User access updated.");
            void load();
          }}
        />
      )}
      {overrideUser && (
        <OverrideDialog
          user={overrideUser}
          tenants={operatingCompanies}
          defaultTenantId={defaultTenantId}
          permissions={permissions}
          onClose={() => setOverrideUser(null)}
          onSaved={() => {
            setOverrideUser(null);
            setNotice("User permission exception saved.");
            void load();
          }}
        />
      )}
    </main>
  );
}

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" /> Loading access data…
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-dashed p-10 text-center">
      <BadgeCheck className="mx-auto size-7 text-muted-foreground" />
      <h3 className="mt-2 font-medium">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function InviteDialog({
  roles,
  tenants: companyOptions,
  defaultTenantId,
  onClose,
  onSaved,
}: {
  roles: AccessRole[];
  tenants: AccessTenant[];
  defaultTenantId: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedCompanies, setSelectedCompanies] = useState<number[]>([
    defaultTenantId,
  ]);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    employee_code: "",
    designation: "",
    department: "",
    access_role_id: "",
  });
  const availableRoles = roles.filter(
    (role) =>
      !role.tenant_id ||
      (selectedCompanies.length === 1 &&
        selectedCompanies.includes(role.tenant_id)),
  );
  useEffect(() => {
    if (!form.access_role_id && availableRoles[0])
      setForm((value) => ({
        ...value,
        access_role_id: String(availableRoles[0].id),
      }));
  }, [availableRoles, form.access_role_id]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = inviteUserAccessSchema.parse({
        ...form,
        access_role_id: Number(form.access_role_id),
        tenant_ids: selectedCompanies,
      });
      const result = await invokeAccess<{ email_sent: boolean }>(
        "invite_user",
        { ...payload, default_tenant_id: selectedCompanies[0] },
      );
      onSaved(
        result.email_sent
          ? "Invitation sent. The user can set a password from the email."
          : "Account created. Password setup email failed; resend it after checking the email configuration.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not invite user.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Invite a user" close={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              "first_name",
              "last_name",
              "email",
              "phone",
              "employee_code",
              "designation",
              "department",
            ] as const
          ).map((field) => (
            <div
              key={field}
              className={field === "email" ? "sm:col-span-2" : ""}
            >
              <Label htmlFor={`invite-${field}`} className="capitalize">
                {field.replaceAll("_", " ")}
                {["first_name", "last_name", "email"].includes(field)
                  ? " *"
                  : ""}
              </Label>
              <Input
                id={`invite-${field}`}
                required={["first_name", "last_name", "email"].includes(field)}
                type={field === "email" ? "email" : "text"}
                value={form[field]}
                onChange={(event) =>
                  setForm({ ...form, [field]: event.target.value })
                }
              />
            </div>
          ))}
        </div>
        <div>
          <Label>Operating companies *</Label>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {companyOptions.map((tenant) => (
              <label
                key={tenant.id}
                className="flex items-center gap-2 rounded-md border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={selectedCompanies.includes(tenant.id)}
                  onChange={(event) =>
                    setSelectedCompanies(
                      event.target.checked
                        ? [...selectedCompanies, tenant.id]
                        : selectedCompanies.filter((id) => id !== tenant.id),
                    )
                  }
                />
                {tenant.name}
              </label>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="invite-role">Role *</Label>
          <select
            id="invite-role"
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={form.access_role_id}
            required
            onChange={(event) =>
              setForm({ ...form, access_role_id: event.target.value })
            }
          >
            {availableRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Send invitation"
        />
      </form>
    </Modal>
  );
}

function RoleDialog({
  role,
  permissions,
  tenants: companyOptions,
  onClose,
  onSaved,
}: {
  role: AccessRole;
  permissions: Array<{
    permission_key: string;
    module: string;
    action: string;
    description: string;
  }>;
  tenants: AccessTenant[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const granted = new Map(
    draft.permissions.map((permission) => [
      permission.permission_key,
      permission,
    ]),
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const roleKey =
        draft.role_key ||
        draft.label
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "");
      const payload = accessRoleSchema.parse({
        role_id: draft.id || undefined,
        role_key: roleKey,
        label: draft.label,
        description: draft.description,
        tenant_id: draft.tenant_id,
        permissions: draft.permissions,
      });
      await invokeAccess("save_role", payload);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save role.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={draft.id ? `Edit ${draft.label}` : "Create custom role"}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Role name</Label>
            <Input
              required
              minLength={2}
              value={draft.label}
              onChange={(event) =>
                setDraft({ ...draft, label: event.target.value })
              }
            />
          </div>
          <div>
            <Label>Operating company</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={draft.tenant_id ?? 1}
              onChange={(event) =>
                setDraft({ ...draft, tenant_id: Number(event.target.value) })
              }
            >
              {companyOptions.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label>Description</Label>
          <Input
            value={draft.description}
            onChange={(event) =>
              setDraft({ ...draft, description: event.target.value })
            }
          />
        </div>
        <div className="max-h-[45vh] overflow-auto rounded-md border">
          {permissions.map((permission) => {
            const value = granted.get(permission.permission_key);
            return (
              <label
                key={permission.permission_key}
                className="flex items-center justify-between gap-4 border-b p-2.5 text-sm last:border-0"
              >
                <span>
                  <span className="font-medium">{permission.module}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {permission.action}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <select
                    aria-label={`${permission.permission_key} scope`}
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                    value={value?.data_scope || "tenant"}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        permissions: value
                          ? draft.permissions.map((item) =>
                              item.permission_key === permission.permission_key
                                ? { ...item, data_scope: event.target.value }
                                : item,
                            )
                          : [
                              ...draft.permissions,
                              {
                                permission_key: permission.permission_key,
                                allowed: false,
                                data_scope: event.target.value,
                              },
                            ],
                      })
                    }
                  >
                    {scopeValues.map((scope) => (
                      <option key={scope}>{scope}</option>
                    ))}
                  </select>
                  <input
                    type="checkbox"
                    checked={value?.allowed || false}
                    aria-label={`Allow ${permission.permission_key}`}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        permissions: value
                          ? draft.permissions.map((item) =>
                              item.permission_key === permission.permission_key
                                ? { ...item, allowed: event.target.checked }
                                : item,
                            )
                          : [
                              ...draft.permissions,
                              {
                                permission_key: permission.permission_key,
                                allowed: event.target.checked,
                                data_scope: "tenant",
                              },
                            ],
                      })
                    }
                  />
                </span>
              </label>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions onClose={onClose} busy={busy} submitLabel="Save role" />
      </form>
    </Modal>
  );
}

function AssignmentDialog({
  user,
  roles,
  tenants: companyOptions,
  onLoadRoles,
  onClose,
  onSaved,
}: {
  user: UserRow;
  roles: AccessRole[];
  tenants: AccessTenant[];
  onLoadRoles: () => Promise<AccessRole[]>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [allRoles, setAllRoles] = useState(roles);
  const [roleId, setRoleId] = useState(
    String(
      user.memberships.find((item) => item.is_default)?.access_role_id ||
        user.memberships[0]?.access_role_id ||
        "",
    ),
  );
  const [companyIds, setCompanyIds] = useState(
    user.memberships
      .slice()
      .sort((a, b) => Number(b.is_default) - Number(a.is_default))
      .map((item) => item.tenant_id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!allRoles.length)
      void onLoadRoles()
        .then((result) => {
          setAllRoles(result);
          if (!roleId && result[0]) setRoleId(String(result[0].id));
        })
        .catch((cause) => setError(String(cause)));
  }, [allRoles.length, onLoadRoles, roleId]);
  const allowedRoles = allRoles.filter(
    (role) =>
      !role.tenant_id ||
      (companyIds.length === 1 && companyIds.includes(role.tenant_id)),
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = userAccessAssignmentSchema.parse({
        user_id: user.user_id,
        access_role_id: Number(roleId),
        tenant_ids: companyIds,
        default_tenant_id: companyIds[0],
      });
      await invokeAccess("assign_user", payload);
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update user access.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Manage ${user.first_name} ${user.last_name}`}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <Label>Operating companies</Label>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {companyOptions.map((tenant) => (
              <label
                key={tenant.id}
                className="flex items-center gap-2 rounded-md border p-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={companyIds.includes(tenant.id)}
                  onChange={(event) =>
                    setCompanyIds(
                      event.target.checked
                        ? [...companyIds, tenant.id]
                        : companyIds.filter((id) => id !== tenant.id),
                    )
                  }
                />
                {tenant.name}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            First selected company is the default workspace.
          </p>
        </div>
        <div>
          <Label>Role</Label>
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={roleId}
            required
            onChange={(event) => setRoleId(event.target.value)}
          >
            {allowedRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions onClose={onClose} busy={busy} submitLabel="Save access" />
      </form>
    </Modal>
  );
}

function OverrideDialog({
  user,
  tenants: companyOptions,
  defaultTenantId,
  permissions,
  onClose,
  onSaved,
}: {
  user: UserRow;
  tenants: AccessTenant[];
  defaultTenantId: number;
  permissions: Array<{
    permission_key: string;
    module: string;
    action: string;
    description: string;
  }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tenantId, setTenantId] = useState(String(defaultTenantId));
  const [permissionKey, setPermissionKey] = useState(
    permissions[0]?.permission_key || "",
  );
  const [effect, setEffect] = useState<"allow" | "deny">("deny");
  const [dataScope, setDataScope] = useState("tenant");
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = userAccessOverrideSchema.parse({
        user_id: user.user_id,
        tenant_id: Number(tenantId),
        permission_key: permissionKey,
        effect,
        data_scope: dataScope,
        reason,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      });
      await invokeAccess("save_override", payload);
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save the permission exception.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Permission exception · ${user.first_name} ${user.last_name}`}
      close={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <div>
          <Label>Operating company</Label>
          <select
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
          >
            {companyOptions.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Permission</Label>
          <select
            required
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={permissionKey}
            onChange={(event) => setPermissionKey(event.target.value)}
          >
            {permissions.map((permission) => (
              <option
                key={permission.permission_key}
                value={permission.permission_key}
              >
                {permission.module} · {permission.action}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Decision</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={effect}
              onChange={(event) =>
                setEffect(event.target.value as "allow" | "deny")
              }
            >
              <option value="deny">Deny permission</option>
              <option value="allow">Allow permission</option>
            </select>
          </div>
          <div>
            <Label>Data scope</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={dataScope}
              onChange={(event) => setDataScope(event.target.value)}
            >
              {scopeValues.map((scope) => (
                <option key={scope}>{scope}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label>Reason *</Label>
          <Input
            minLength={5}
            maxLength={500}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why is this exception needed?"
          />
        </div>
        <div>
          <Label>Expires at (optional)</Label>
          <Input
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Permission grants are limited to the permissions and scopes you hold.
          Denials take precedence over role grants.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ModalActions
          onClose={onClose}
          busy={busy}
          submitLabel="Save exception"
        />
      </form>
    </Modal>
  );
}

function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-t-xl border bg-background p-4 shadow-xl sm:rounded-xl sm:p-6"
      >
        <header className="mb-4 flex items-start justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            className="rounded px-2 text-muted-foreground hover:bg-muted"
            onClick={close}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
function ModalActions({
  onClose,
  busy,
  submitLabel,
}: {
  onClose: () => void;
  busy: boolean;
  submitLabel: string;
}) {
  return (
    <footer className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy}>
        {busy && <LoaderCircle className="mr-2 size-4 animate-spin" />}
        {submitLabel}
      </Button>
    </footer>
  );
}
