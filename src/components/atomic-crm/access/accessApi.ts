import { invokeEdgeFunction } from "../providers/supabase/invokeEdgeFunction";
import { deviceTrustHeaders } from "../mfa/trustedDevice";

export type UserRow = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  status: string;
  administrator: boolean;
  /** Null until the person has signed in for the first time. */
  last_sign_in_at?: string | null;
  phone?: string;
  employee_code?: string | null;
  designation?: string;
  department?: string;
  memberships: Array<{
    tenant_id: number;
    is_default: boolean;
    access_role_id: number;
    access_role?: { label: string; role_key?: string };
    status?: string;
    is_temporary?: boolean;
    effective_from?: string | null;
    effective_to?: string | null;
  }>;
};
export type AccessRole = {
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
export type AccessTenant = { id: number; name: string };

export const tenants = [
  { id: 1, name: "Goldland Contracting LLC" },
  { id: 2, name: "Abbadi Tech" },
  { id: 3, name: "Casavera" },
];

export async function invokeAccess<T>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  // functions.invoke sends the current session; errors carry the server's
  // reason (e.g. expired session, missing permission) instead of a generic
  // "non-2xx status code".
  const data = await invokeEdgeFunction<
    T & { error?: string; message?: string }
  >("user-access", { action, ...payload }, await deviceTrustHeaders());
  if (data.error) throw new Error(data.message || data.error);
  return data;
}
