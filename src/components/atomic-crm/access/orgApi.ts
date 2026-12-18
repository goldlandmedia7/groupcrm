import { getSupabaseClient } from "../providers/supabase/supabase";

export type Department = {
  id: number;
  name: string;
  head_user_id: string | null;
  is_active: boolean;
};

export type OrgPerson = {
  user_id: string;
  sale_id: number;
  first_name: string;
  last_name: string;
  email: string;
  department_id: number | null;
  department_name: string | null;
  manager_user_id: string | null;
  role_label: string | null;
};

const toError = (error: { message?: string } | null, fallback: string) =>
  new Error(error?.message || fallback);

export async function loadDepartments(tenantId: number): Promise<Department[]> {
  const { data, error } = await getSupabaseClient()
    .from("departments")
    .select("id, name, head_user_id, is_active")
    .eq("tenant_id", tenantId)
    .order("name");
  if (error) throw toError(error, "Could not load departments.");
  return data ?? [];
}

/** People of the company the caller may manage (everyone for admins). */
export async function loadOrgPeople(tenantId: number): Promise<OrgPerson[]> {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_assignable_users",
    { _tenant_id: tenantId, _permission_key: "users.manage" },
  );
  if (error) throw toError(error, "Could not load people.");
  return (data ?? []) as OrgPerson[];
}

export async function saveDepartment(input: {
  tenantId: number;
  departmentId: number | null;
  name: string;
  headUserId: string | null;
  isActive: boolean;
}): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc("crm_save_department", {
    _tenant_id: input.tenantId,
    _department_id: input.departmentId,
    _name: input.name,
    _head_user_id: input.headUserId,
    _is_active: input.isActive,
  });
  if (error) throw toError(error, "Could not save the department.");
  return data as number;
}

export async function setReporting(input: {
  tenantId: number;
  userId: string;
  departmentId: number | null;
  managerUserId: string | null;
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc("crm_set_reporting", {
    _tenant_id: input.tenantId,
    _user_id: input.userId,
    _department_id: input.departmentId,
    _manager_user_id: input.managerUserId,
  });
  if (error) throw toError(error, "Could not update the reporting line.");
}

export const personName = (
  person: Pick<OrgPerson, "first_name" | "last_name">,
) => `${person.first_name} ${person.last_name}`.trim();
