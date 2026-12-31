/**
 * Change history of a record, read from user_access_audit_events. The
 * database writes one event per create, edit or delete (migration
 * 20261223100000); this module turns an event into readable lines.
 */

export type HistoryKind = "project" | "lead" | "quotation" | "invoice";

export interface HistoryEvent {
  id: number;
  created_at: string;
  actor_user_id: string | null;
  action: string;
  details: Record<string, unknown>;
}

export interface HistoryNames {
  /** Person name by auth user id (who made the change). */
  byUserId: ReadonlyMap<string, string>;
  /** Person name by sales id (owner and project lead fields). */
  bySalesId: ReadonlyMap<number, string>;
}

/** Where a record's events live: the id key in details and the action prefix. */
export const HISTORY_SOURCE: Record<
  HistoryKind,
  { idKey: string; actionLike: string; noun: string }
> = {
  project: { idKey: "project_id", actionLike: "project%", noun: "project" },
  lead: { idKey: "deal_id", actionLike: "lead.%", noun: "lead" },
  quotation: {
    idKey: "quotation_id",
    actionLike: "quotation.%",
    noun: "quotation",
  },
  invoice: { idKey: "invoice_id", actionLike: "invoice.%", noun: "invoice" },
};

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  reference_no: "Reference number",
  scope_summary: "Scope",
  contract_value: "Contract value",
  site_location: "Site location",
  start_date: "Start date",
  target_completion_date: "Target handover",
  status: "Status",
  current_stage: "Stage",
  stage: "Stage",
  engineer_id: "Project lead",
  authorities: "Authorities",
  completed_authorities: "Completed authorities",
  permit_expiry_date: "Permit expiry",
  deal_id: "Lead",
  project_id: "Project",
  advance_amount: "Advance",
  advance_paid_on: "Advance paid on",
  advance_method: "Advance method",
  advance_reference: "Advance reference",
  amount: "Value",
  description: "Description",
  expected_closing_date: "Expected closing",
  sales_id: "Assigned to",
  owner_id: "Owner",
  company_id: "Company",
  contact_ids: "Contacts",
  categories: "Category",
  next_follow_up: "Next follow-up",
  lead_source: "Source",
  reason: "Reason",
  high_risk: "High risk",
  archived_at: "Archived",
  converted_at: "Converted to project",
  quote_number: "Number",
  invoice_number: "Number",
  client_name: "Client",
  client_company: "Client company",
  client_phone: "Client phone",
  client_email: "Client email",
  client_trn: "Client TRN",
  document_type: "Type",
  issue_date: "Issue date",
  valid_until: "Valid until",
  due_date: "Due date",
  subtotal: "Subtotal",
  gross_amount: "Amount before VAT",
  vat_rate: "VAT rate",
  vat_amount: "VAT",
  total_amount: "Total",
  retention_rate: "Retention rate",
  retention_amount: "Retention",
  net_payable: "Amount payable",
  amount_paid: "Paid",
  balance_due: "Balance due",
  payment_method: "Payment method",
  payment_reference: "Payment reference",
  payment_date: "Payment date",
  quotation_ref: "Quotation",
  notes: "Notes",
  line_items: "Line items",
  payment_milestones: "Payment terms",
};

const LIST_NOUNS: Record<string, string> = {
  milestones: "milestone",
  daily_logs: "daily log entry",
  team_members: "team member",
  noc_documents: "document",
};

const LIST_FIELD_LABELS: Record<string, string> = {
  completed: "Done",
  due_date: "Due date",
  work_summary: "Work summary",
  manpower_count: "Manpower",
  role: "Role",
  status: "Status",
  expiry_date: "Expiry date",
};

const MONEY = new Set([
  "contract_value",
  "advance_amount",
  "amount",
  "subtotal",
  "gross_amount",
  "vat_amount",
  "total_amount",
  "retention_amount",
  "net_payable",
  "amount_paid",
  "balance_due",
]);
const RATES = new Set(["vat_rate", "retention_rate"]);
const PEOPLE = new Set(["engineer_id", "sales_id", "owner_id"]);
const RECORD_REFS: Record<string, string> = {
  deal_id: "Lead",
  project_id: "Project",
  company_id: "Company",
};

const MAX_TEXT = 120;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T/;

const humanize = (value: string) => {
  const words = value.replace(/[_-]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const fieldLabel = (field: string): string =>
  FIELD_LABELS[field] ?? humanize(field);

const formatDate = (value: string) => {
  const date = new Date(DATE_ONLY.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const clip = (text: string) =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT).trimEnd()}…` : text;

/** One stored value as a person would read it. */
export function formatValue(
  field: string,
  value: unknown,
  names: HistoryNames,
): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (value.length === 0) return "none";
    if (field === "contact_ids") {
      return `${value.length} ${value.length === 1 ? "contact" : "contacts"}`;
    }
    return clip(value.map(String).join(", "));
  }
  // Numbers arrive as JSON numbers; numeric-looking text (phones) stays text.
  if (typeof value === "number") {
    const number = value;
    if (MONEY.has(field)) {
      return new Intl.NumberFormat("en-AE", {
        style: "currency",
        currency: "AED",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })
        .format(number)
        .replace(/\s/g, " ");
    }
    if (RATES.has(field)) return `${Math.round(number * 10000) / 100}%`;
    if (PEOPLE.has(field)) {
      return names.bySalesId.get(number) ?? `Person #${number}`;
    }
    if (field in RECORD_REFS) return `${RECORD_REFS[field]} #${number}`;
    return String(value);
  }
  const text = String(value);
  if (DATE_ONLY.test(text) || TIMESTAMP.test(text)) return formatDate(text);
  if (field === "status" || field === "stage" || field === "current_stage") {
    return humanize(text);
  }
  return clip(text);
}

interface ListDiff {
  added?: string[];
  removed?: string[];
  changed?: Array<{ item: string; field: string; from: unknown; to: unknown }>;
}

function describeList(field: string, diff: ListDiff): string[] {
  const noun = LIST_NOUNS[field] ?? "item";
  const lines: string[] = [];
  for (const item of diff.added ?? []) lines.push(`Added ${noun} “${item}”`);
  for (const item of diff.removed ?? [])
    lines.push(`Removed ${noun} “${item}”`);
  for (const change of diff.changed ?? []) {
    if (change.field === "completed") {
      lines.push(
        change.to === true
          ? `Marked ${noun} “${change.item}” done`
          : `Marked ${noun} “${change.item}” not done`,
      );
      continue;
    }
    const label = LIST_FIELD_LABELS[change.field] ?? humanize(change.field);
    const from = formatValue(change.field, change.from, EMPTY_NAMES);
    const to = formatValue(change.field, change.to, EMPTY_NAMES);
    lines.push(`“${change.item}”: ${label} changed from ${from} to ${to}`);
  }
  return lines;
}

const EMPTY_NAMES: HistoryNames = { byUserId: new Map(), bySalesId: new Map() };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The changed fields of an edit, one readable line each. */
export function describeChanges(
  changes: unknown,
  names: HistoryNames,
): string[] {
  if (!isRecord(changes)) return [];
  const lines: string[] = [];
  for (const [field, change] of Object.entries(changes)) {
    if (!isRecord(change)) continue;
    if (isRecord(change.list)) {
      lines.push(...describeList(field, change.list as ListDiff));
    } else if (change.changed === true) {
      lines.push(`Changed the ${fieldLabel(field).toLowerCase()}`);
    } else {
      lines.push(
        `${fieldLabel(field)} changed from ${formatValue(field, change.from, names)} to ${formatValue(field, change.to, names)}`,
      );
    }
  }
  return lines;
}

const VERBS: Record<string, string> = {
  created: "created",
  updated: "edited",
  deleted: "deleted",
};

/** What the person did, e.g. "edited the project". */
export function describeAction(event: HistoryEvent, kind: HistoryKind): string {
  const [subject, verb = ""] = event.action.split(".");
  if (subject === "project_note") {
    const what = event.details.kind === "review" ? "review" : "comment";
    const done = verb === "created" ? "added" : (VERBS[verb] ?? verb);
    return `${done} a ${what}`;
  }
  return `${VERBS[verb] ?? verb} the ${HISTORY_SOURCE[kind].noun}`;
}

export const actorName = (
  event: Pick<HistoryEvent, "actor_user_id">,
  names: HistoryNames,
): string =>
  (event.actor_user_id && names.byUserId.get(event.actor_user_id)) || "Someone";
