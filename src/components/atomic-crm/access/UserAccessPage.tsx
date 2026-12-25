import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useSearchParams } from "react-router";
import {
  BadgeCheck,
  ClipboardCheck,
  Inbox,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Network,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  invokeAccess,
  tenants,
  type AccessRole,
  type AccessTenant,
  type UserRow,
} from "./accessApi";
import { InviteDialog } from "./InviteDialog";
import { RoleDialog } from "./RoleDialog";
import { AssignmentDialog } from "./AssignmentDialog";
import { OverrideDialog } from "./OverrideDialog";
import { OrganisationTab } from "./OrganisationTab";
import { OffboardDialog } from "./OffboardDialog";
import { EditUserDialog } from "./EditUserDialog";
import { useConfirmDialog } from "../misc/useConfirmDialog";
import { RoleAccessSummary } from "./RoleAccessSummary";
import { displayName, grantsAdminPowers } from "./roleSummary";
import { SetupLinkDialog } from "./SetupLinkDialog";
import { UserAccessPanel } from "./UserAccessPanel";
import { RequestsTab } from "./RequestsTab";
import { ReviewsTab } from "./ReviewsTab";
import { MembershipChip } from "./MembershipChip";
import { expireMemberships } from "./lifecycleApi";
import { usePendingRequestCount } from "./usePendingRequestCount";
import { CardListSkeleton } from "../misc/Skeletons";

const ACCESS_TABS = [
  "users",
  "requests",
  "reviews",
  "roles",
  "organisation",
  "audit",
] as const;
type AccessTab = (typeof ACCESS_TABS)[number];
const isAccessTab = (value: string | null): value is AccessTab =>
  ACCESS_TABS.some((tab) => tab === value);

export function UserAccessPage() {
  // The open tab lives in the URL so a notification can link straight to
  // Requests and a refresh keeps the admin where they were.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab: AccessTab = isAccessTab(requestedTab) ? requestedTab : "users";
  const setTab = (next: AccessTab) =>
    setSearchParams(next === "users" ? {} : { tab: next }, { replace: true });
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
  const { confirm, confirmDialog } = useConfirmDialog();
  const [notice, setNotice] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [roleDraft, setRoleDraft] = useState<AccessRole | null>(null);
  const [assignmentUser, setAssignmentUser] = useState<UserRow | null>(null);
  const [overrideUser, setOverrideUser] = useState<UserRow | null>(null);
  const [offboardUser, setOffboardUser] = useState<UserRow | null>(null);
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [accessUser, setAccessUser] = useState<UserRow | null>(null);
  const [setupLinkUser, setSetupLinkUser] = useState<UserRow | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [operatingCompanies, setOperatingCompanies] =
    useState<AccessTenant[]>(tenants);
  const [defaultTenantId, setDefaultTenantId] = useState(1);
  const [canManageRoles, setCanManageRoles] = useState(false);
  const [actorUserId, setActorUserId] = useState("");
  const pendingRequests = usePendingRequestCount(actorUserId);
  const [statusSavingUserId, setStatusSavingUserId] = useState("");

  // Apply any end dates that passed before showing who has access.
  useEffect(() => {
    void expireMemberships().catch(() => undefined);
  }, []);

  useEffect(() => {
    void invokeAccess<{
      actor_user_id: string;
      tenants: AccessTenant[];
      default_tenant_id: number | null;
      can_manage_roles: boolean;
      is_super_admin?: boolean;
    }>("context")
      .then((context) => {
        setActorUserId(context.actor_user_id);
        if (context.tenants.length) setOperatingCompanies(context.tenants);
        if (context.default_tenant_id)
          setDefaultTenantId(context.default_tenant_id);
        setCanManageRoles(context.can_manage_roles);
        setIsSuperAdmin(context.is_super_admin === true);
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
      if (tab === "users" || tab === "requests" || tab === "reviews") {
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
      } else if (tab === "audit") {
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
    if (
      nextStatus === "suspended" &&
      !(await confirm({
        title: `Suspend ${user.first_name} ${user.last_name}?`,
        body: "They will be signed out and cannot sign in until you reactivate them. Nothing they created is deleted.",
        confirmLabel: "Suspend account",
        cancelLabel: "Keep active",
      }))
    )
      return;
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
  // Admins can only be managed by a Super Admin (the server enforces it too).
  const isAdminUser = (user: UserRow) =>
    user.administrator ||
    user.memberships.some((membership) =>
      grantsAdminPowers(
        roles.find((role) => role.id === membership.access_role_id)
          ?.permissions ?? [],
      ),
    );
  const lockedFor = (user: UserRow) => !isSuperAdmin && isAdminUser(user);
  const resendSetup = async (user: UserRow) => {
    setStatusSavingUserId(user.user_id);
    setError("");
    try {
      await invokeAccess("resend_setup", { user_id: user.user_id });
      setNotice(`Setup email sent to ${user.email}.`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send the email.",
      );
    } finally {
      setStatusSavingUserId("");
    }
  };
  const resetTwoStep = async (user: UserRow) => {
    if (
      !(await confirm({
        title: `Reset two-step login for ${user.first_name} ${user.last_name}?`,
        body: "This removes their authenticator app and signs them out everywhere. They will set up a new one the next time they sign in.",
        confirmLabel: "Reset two-step login",
      }))
    )
      return;
    setStatusSavingUserId(user.user_id);
    setError("");
    try {
      await invokeAccess("reset_mfa", { user_id: user.user_id });
      setNotice("Two-step login reset. The person has been signed out.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not reset two-step login.",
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
      { id: "requests" as const, label: "Requests", icon: Inbox },
      { id: "reviews" as const, label: "Reviews", icon: ClipboardCheck },
      { id: "roles" as const, label: "Roles & permissions", icon: Shield },
      { id: "organisation" as const, label: "Organisation", icon: Network },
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
    <main className="mx-auto w-full max-w-7xl space-y-5 md:p-6">
      {confirmDialog}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-muted-foreground">Administration</p>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            Users & access
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage team accounts, company membership, and permission roles.
          </p>
        </div>
        {tab === "users" && (
          <Button
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => {
              setNotice("");
              setShowInvite(true);
            }}
          >
            <Plus className="mr-2 size-4" /> Add user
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
            className={`flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm ${tab === id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground"}`}
            aria-current={tab === id ? "page" : undefined}
          >
            <Icon className="size-4" />
            {label}
            {id === "requests" && pendingRequests > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
                {pendingRequests}
                <span className="sr-only"> waiting</span>
              </span>
            )}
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
              className="size-10 shrink-0 p-0 sm:size-9"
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
              {users.map((user, index) => (
                <article
                  key={user.user_id}
                  className="ui-rise flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                  style={{ "--i": index } as CSSProperties}
                >
                  <div className="min-w-0">
                    <h2 className="truncate font-medium">
                      {displayName(user)}
                    </h2>
                    <p className="truncate text-sm text-muted-foreground">
                      {user.email}
                      {user.designation ? ` · ${user.designation}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {user.memberships.map((membership) => (
                        <MembershipChip
                          key={membership.tenant_id}
                          membership={membership}
                          companyName={
                            operatingCompanies.find(
                              (tenant) => tenant.id === membership.tenant_id,
                            )?.name || `Company ${membership.tenant_id}`
                          }
                        />
                      ))}
                      <span className="rounded-full border px-2.5 py-1 text-xs capitalize">
                        {user.status}
                      </span>
                      {!user.last_sign_in_at && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                          Never signed in
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>button]:h-10 sm:[&>button]:h-8">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAccessUser(user)}
                    >
                      View access
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={lockedFor(user)}
                      title={
                        lockedFor(user)
                          ? "Only a Super Admin can manage an administrator"
                          : undefined
                      }
                      onClick={() => setAssignmentUser(user)}
                    >
                      Manage access
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={lockedFor(user)}
                      title={
                        lockedFor(user)
                          ? "Only a Super Admin can edit an administrator"
                          : undefined
                      }
                      onClick={() => setEditUser(user)}
                    >
                      Edit details
                    </Button>
                    {!user.last_sign_in_at &&
                      user.status === "active" &&
                      !lockedFor(user) && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={statusSavingUserId === user.user_id}
                            onClick={() => void resendSetup(user)}
                          >
                            Resend setup email
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSetupLinkUser(user)}
                          >
                            Setup link
                          </Button>
                        </>
                      )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={
                        user.user_id === actorUserId ||
                        lockedFor(user) ||
                        user.administrator ||
                        user.memberships.some(
                          (membership) =>
                            membership.access_role?.role_key === "super_admin",
                        )
                      }
                      title="Give this person one extra permission for a limited time"
                      onClick={() => setOverrideUser(user)}
                    >
                      Extra access
                    </Button>
                    {user.user_id !== actorUserId && !lockedFor(user) && (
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
                    {user.user_id !== actorUserId && !lockedFor(user) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={statusSavingUserId === user.user_id}
                        onClick={() => void resetTwoStep(user)}
                      >
                        Reset two-step login
                      </Button>
                    )}
                    {user.user_id !== actorUserId &&
                      !lockedFor(user) &&
                      user.status !== "deactivated" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => setOffboardUser(user)}
                        >
                          Offboard
                        </Button>
                      )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="No users found"
              text="Add a team member or change the search."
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
              {roles.map((role, index) => (
                <article
                  key={role.id}
                  className="ui-rise rounded-xl border bg-card p-4 transition-shadow hover:shadow-md"
                  style={{ "--i": index } as CSSProperties}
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
                  <div className="mt-3">
                    <RoleAccessSummary
                      grants={role.permissions}
                      title="People with this role can"
                    />
                  </div>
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
      {tab === "requests" && (
        <RequestsTab
          users={users}
          companies={operatingCompanies}
          actorUserId={actorUserId}
          onChanged={setNotice}
        />
      )}
      {tab === "reviews" && (
        <ReviewsTab
          users={users}
          companies={operatingCompanies}
          actorUserId={actorUserId}
        />
      )}
      {tab === "organisation" && (
        <OrganisationTab
          companies={operatingCompanies}
          defaultTenantId={defaultTenantId}
        />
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
            visibleAudit.map((event, index) => (
              <article
                key={event.id}
                className="ui-rise rounded-xl border bg-card p-4"
                style={{ "--i": index } as CSSProperties}
              >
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
          isSuperAdmin={isSuperAdmin}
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
          isSuperAdmin={isSuperAdmin}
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
      {accessUser && (
        <UserAccessPanel
          user={accessUser}
          companies={operatingCompanies}
          onChangeRole={
            lockedFor(accessUser)
              ? undefined
              : () => {
                  setAssignmentUser(accessUser);
                  setAccessUser(null);
                }
          }
          onAddException={
            lockedFor(accessUser) || accessUser.user_id === actorUserId
              ? undefined
              : () => {
                  setOverrideUser(accessUser);
                  setAccessUser(null);
                }
          }
          onClose={() => setAccessUser(null)}
        />
      )}
      {setupLinkUser && (
        <SetupLinkDialog
          user={setupLinkUser}
          onClose={() => setSetupLinkUser(null)}
        />
      )}
      {editUser && (
        <EditUserDialog
          user={editUser}
          onClose={() => setEditUser(null)}
          onSaved={() => {
            setEditUser(null);
            setNotice("User details saved.");
            void load();
          }}
        />
      )}
      {offboardUser && (
        <OffboardDialog
          user={offboardUser}
          users={users}
          onClose={() => setOffboardUser(null)}
          onDone={(message) => {
            setOffboardUser(null);
            setNotice(message);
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
  return <CardListSkeleton label="Loading access data" count={4} />;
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
