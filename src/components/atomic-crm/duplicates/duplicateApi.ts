import { getSupabaseClient } from "../providers/supabase/supabase";

export type DuplicateRecordType = "lead" | "contact";

/**
 * A lead or contact with the same phone or email. `recordId`, `label` and
 * `ownerName` are null when the caller may not open that record: the database
 * then only says that it exists.
 */
export interface DuplicateMatch {
  recordType: DuplicateRecordType;
  recordId: number | null;
  tenantId: number;
  label: string | null;
  ownerName: string | null;
  matchedOn: "phone" | "email";
  canOpen: boolean;
}

export interface DuplicateQuery {
  /** Operating company; null searches every company the caller may add to. */
  tenantId: number | null;
  phone?: string | null;
  email?: string | null;
  excludeType?: DuplicateRecordType;
  excludeId?: number | null;
}

const MIN_PHONE_DIGITS = 7;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A phone with enough digits to be a real number, else null. */
export const phoneToCheck = (phone?: string | null): string | null => {
  const trimmed = phone?.trim() ?? "";
  return trimmed.replace(/\D/g, "").length >= MIN_PHONE_DIGITS ? trimmed : null;
};

/** A complete-looking email, else null. */
export const emailToCheck = (email?: string | null): string | null => {
  const trimmed = email?.trim().toLowerCase() ?? "";
  return EMAIL_PATTERN.test(trimmed) ? trimmed : null;
};

export const hasSomethingToCheck = (query: DuplicateQuery): boolean =>
  phoneToCheck(query.phone) != null || emailToCheck(query.email) != null;

interface DuplicateRow {
  record_type: DuplicateRecordType;
  record_id: number | null;
  tenant_id: number;
  label: string | null;
  owner_name: string | null;
  matched_on: "phone" | "email";
  can_open: boolean;
}

export async function findDuplicates(
  query: DuplicateQuery,
): Promise<DuplicateMatch[]> {
  const phone = phoneToCheck(query.phone);
  const email = emailToCheck(query.email);
  if (!phone && !email) return [];
  const { data, error } = await getSupabaseClient().rpc("crm_find_duplicates", {
    _tenant_id: query.tenantId,
    _phone: phone,
    _email: email,
    _exclude_type: query.excludeType ?? null,
    _exclude_id: query.excludeId ?? null,
  });
  if (error) throw new Error(error.message || "Could not check for duplicates");
  return ((data ?? []) as DuplicateRow[]).map((row) => ({
    recordType: row.record_type,
    recordId: row.record_id,
    tenantId: row.tenant_id,
    label: row.label,
    ownerName: row.owner_name,
    matchedOn: row.matched_on,
    canOpen: row.can_open,
  }));
}
