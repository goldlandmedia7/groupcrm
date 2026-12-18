import { z } from "zod";

/**
 * Data scopes, narrowest first. The database enforces own / team /
 * department with row policies only on modules whose records have an owner
 * (see crm_record_scoped_module), so the UI offers them only there.
 */
export const DATA_SCOPES = [
  "own",
  "team",
  "department",
  "tenant",
  "group",
] as const;
export type DataScope = (typeof DATA_SCOPES)[number];
export const dataScopeSchema = z.enum(DATA_SCOPES);

export const SCOPE_LABELS: Record<DataScope, string> = {
  own: "Own records",
  team: "Own + team",
  department: "Department",
  tenant: "Whole company",
  group: "All companies",
};

export const SCOPE_HINTS: Record<DataScope, string> = {
  own: "Only records the person owns or is assigned to.",
  team: "Their records plus those of everyone who reports to them.",
  department: "Everyone in the departments they belong to or head.",
  tenant: "Every record in the company.",
  group: "Every record in all three companies.",
};

const RECORD_SCOPED_MODULES = new Set([
  "contacts",
  "contact_notes",
  "deals",
  "deal_notes",
  "leads",
  "projects",
  "tasks",
  "daily_reports",
]);

export const isRecordScopedPermission = (permissionKey: string): boolean =>
  RECORD_SCOPED_MODULES.has(permissionKey.split(".")[0]);

/** Scopes an admin may pick for a permission in a role or an override. */
export const scopeOptionsFor = (permissionKey: string): DataScope[] =>
  isRecordScopedPermission(permissionKey)
    ? ["own", "team", "department", "tenant"]
    : ["tenant"];
