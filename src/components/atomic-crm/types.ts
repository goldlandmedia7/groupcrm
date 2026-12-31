import type { Identifier, RaRecord } from "ra-core";
export type { Identifier, RaRecord };
import type { ComponentType } from "react";

import type {
  COMPANY_CREATED,
  CONTACT_CREATED,
  CONTACT_NOTE_CREATED,
  DEAL_CREATED,
  DEAL_NOTE_CREATED,
} from "./consts";

export type SignUpData = {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
};

export type SalesFormData = {
  avatar?: string;
  email: string;
  secondary_emails?: string[];
  first_name: string;
  last_name: string;
  administrator: boolean;
  disabled: boolean;
  role_key?: string;
  tenant_id?: number;
};

export type Sale = {
  first_name: string;
  last_name: string;
  administrator: boolean;
  avatar?: RAFile;
  disabled?: boolean;
  user_id: string;

  /**
   * This is a copy of the user's email, to make it easier to handle by react admin
   * DO NOT UPDATE this field directly, it should be updated by the backend
   */
  email: string;

  secondary_emails?: string[];

  /**
   * This is used by the fake rest provider to store the password
   * DO NOT USE this field in your code besides the fake rest provider
   * @deprecated
   * NOTE: This field is only used by the fakerest auth provider for demo login.
   * Do not use this field in the Supabase-backed CRM application.
   */
  password?: string;

  /**
   * The tenant this sales user belongs to
   */
  tenant_id?: number;

  /**
   * Accessible tenant IDs for multi-company memberships
   */
  tenant_ids?: string[];

  /**
   * Human-readable role designation
   */
  role_name?: string;

  /**
   * The user's role within the tenant
   */
  role_id?: number;

  /**
   * The user's department within the tenant
   */
  department?: string;

  /**
   * The user's job title within the tenant
   */
  job_title?: string;

  /**
   * Whether the membership is provisional and pending review
   */
  membership_status?: string;

  /**
   * The tenant scope for this user's permissions
   */
  permission_scope?: string;
} & Pick<RaRecord, "id">;

export type Company = {
  tenant_id?: number;
  name: string;
  logo: RAFile;
  sector: string;
  size: 1 | 10 | 50 | 250 | 500;
  linkedin_url: string;
  website: string;
  phone_number: string;
  address: string;
  zipcode: string;
  city: string;
  state_abbr: string;
  sales_id?: Identifier;
  created_at: string;
  description: string;
  revenue: string;
  tax_identifier: string;
  country: string;
  context_links?: string[];
  nb_contacts?: number;
  nb_deals?: number;

  /**
   * The customer organization name (not to be confused with 'tenants')
   */
  customer_organization?: string;
} & Pick<RaRecord, "id">;

export type EmailAndType = {
  email: string;
  type: "Work" | "Home" | "Other";
};

export type PhoneNumberAndType = {
  number: string;
  type: "Work" | "Home" | "Other";
};

export type Contact = {
  first_name: string;
  last_name: string;
  title: string;
  company_id?: Identifier | null;
  tenant_id?: number;
  email_jsonb: EmailAndType[];
  avatar?: Partial<RAFile>;
  linkedin_url?: string | null;
  first_seen: string;
  last_seen: string;
  has_newsletter: boolean;
  tags: number[];
  gender: string;
  sales_id?: Identifier;
  status: string;
  background: string;
  phone_jsonb: PhoneNumberAndType[];
  nb_tasks?: number;
  company_name?: string;
} & Pick<RaRecord, "id">;

export type ContactNote = {
  contact_id: Identifier;
  text: string;
  date: string;
  sales_id: Identifier;
  status: string;
  attachments?: AttachmentNote[];
  tenant_id?: number;
} & Pick<RaRecord, "id">;

export type Deal = {
  name: string;
  company_id: Identifier;
  tenant_id?: number;
  contact_ids: Identifier[];
  categories: string[];
  stage: string;
  description: string;
  amount: number;
  created_at: string;
  updated_at: string;
  archived_at?: string;
  expected_closing_date: string;
  sales_id: Identifier;
  index: number;
  lead_id?: Identifier;
  project_id?: Identifier;
  high_risk?: boolean;
  risk_reason?: string;
  next_followup_at?: string;
  /** Set when the lead was converted to a project */
  converted_at?: string | null;
} & Pick<RaRecord, "id">;

export type ProjectNoteKind = "comment" | "review";
export type ProjectReviewStatus = "on_track" | "needs_attention" | "at_risk";

/** A comment or review written on a project (table project_notes). */
export interface ProjectNote {
  id: Identifier;
  tenant_id: number;
  project_id: Identifier;
  /** Author; set by the database from the signed-in user */
  sales_id: Identifier | null;
  kind: ProjectNoteKind;
  /** Only for reviews */
  review_status: ProjectReviewStatus | null;
  text: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  completed: boolean;
  completed_at?: string;
  due_date?: string | null;
  authority?: string;
  notes?: string;
}

export interface ProjectDailyLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  author_id?: Identifier;
  author_name: string;
  author_role: string;
  work_summary: string;
  manpower_count: number;
  manpower_breakdown?: string;
  materials_received?: string;
  weather_site_condition?: string;
  blockers_or_delays?: string;
  photos_count?: number;
  created_at: string;
}

export interface ProjectDocumentNOC {
  id: string;
  authority: string; // e.g. "Dubai Municipality (DM)", "Dubai Civil Defence (DCD)", "DEWA", "Emaar"
  category: "permit" | "drawing" | "noc" | "contract" | "rams" | "handover";
  title: string;
  reference_no: string;
  status:
    | "approved"
    | "under_review"
    | "revision_required"
    | "pending_submission"
    | "expired";
  submission_date?: string;
  approval_date?: string;
  expiry_date?: string;
  file_type?: string;
  file_size?: string;
  file_url?: string;
  notes?: string;
}

export interface ProjectTeamMember {
  id: string;
  user_id?: Identifier;
  name: string;
  role: string; // "Project Director", "Site Engineer", "Permitting Specialist", "Interior Architect", "Client Rep", "Subcontractor"
  company: string;
  phone?: string;
  email?: string;
  is_primary_contact?: boolean;
}

export type Project = {
  name: string;
  reference_no: string;
  tenant_id: number; // 1: Goldland, 2: Abbadi, 3: Casavera
  /** Lead this project was converted from */
  deal_id?: Identifier | null;
  company_id?: Identifier;
  contact_id?: Identifier;
  /** Project lead (a sales id); null when nobody is assigned. */
  engineer_id?: Identifier | null;
  /** Advance the client paid before the project started (converted leads) */
  advance_amount?: number | null;
  advance_paid_on?: string | null;
  advance_method?: string | null;
  advance_reference?: string | null;
  status: "in_progress" | "on_hold" | "completed" | "delayed" | "cancelled";
  current_stage: string;
  progress_percent: number;
  contract_value: number;
  /** Null for projects imported without a start month */
  start_date: string | null;
  /** Null when no handover date is set (imported projects) */
  target_completion_date: string | null;
  actual_completion_date?: string;
  /** Authorities whose approval the project needs, e.g. ["DM", "DCD"] */
  authorities?: string[];
  /** Authorities that have issued completion */
  completed_authorities?: string[];
  /** Expiry of the current permit (YYYY-MM-DD) */
  permit_expiry_date?: string | null;
  milestones: ProjectMilestone[];
  site_location: string;
  scope_summary: string;
  daily_logs?: ProjectDailyLogEntry[];
  noc_documents?: ProjectDocumentNOC[];
  team_members?: ProjectTeamMember[];
  created_at: string;
  updated_at: string;
} & Pick<RaRecord, "id">;

/** What a project was contracted for and has paid (view project_payments). */
export type ProjectPayments = {
  tenant_id: number;
  /** Before VAT, like the contract */
  contract_amount: number;
  advance_paid: number;
  /** Paid on invoices, without the VAT in each payment */
  invoices_paid: number;
  paid: number;
  /** The advance as entered plus all money received on invoices */
  paid_with_vat: number;
  balance: number;
  /** Still owed on invoices already sent, with VAT */
  payment_due: number;
  next_due_date: string | null;
} & Pick<RaRecord, "id">;

export interface MeetingParticipant {
  id: string;
  userId: Identifier;
  name: string;
  role: "host" | "attendee" | "guest";
  inviteStatus:
    "invited" | "admitted" | "declined" | "joined" | "left" | "removed";
  guestEmail?: string;
  admittedAt?: string;
  joinedAt?: string;
  isVideoOn?: boolean;
  isMuted?: boolean;
}

export type MeetingInviteStatus =
  | "invited"
  | "waiting"
  | "admitted"
  | "declined"
  | "joined"
  | "left"
  | "removed";

/** A row of public.meeting_participants (guest when user_id is null). */
export type MeetingParticipantRecord = {
  id: string;
  meeting_id: Identifier;
  user_id: string | null;
  guest_name: string | null;
  guest_email: string | null;
  role: "host" | "attendee" | "guest";
  invite_status: MeetingInviteStatus;
  requested_at: string | null;
  admitted_at: string | null;
  joined_at: string | null;
};

export type Meeting = {
  title: string;
  tenant_id: number; // 1: Goldland, 2: Abbadi, 3: Casavera
  kind: "instant" | "scheduled" | "call";
  agenda?: string;
  host_id?: Identifier;
  project_id?: Identifier;
  lead_id?: Identifier;
  task_id?: Identifier;
  conversation_id?: number;
  scheduled_start: string;
  scheduled_end: string;
  timezone: string;
  status: "scheduled" | "live" | "ended" | "cancelled" | "missed";
  room_name?: string;
  join_code: string;
  guest_access: "off" | "waiting_room" | "open";
  max_guests: number;
  join_before_host?: boolean;
  created_by?: string;
  participants?: MeetingParticipant[];
  outcomes?: Array<{
    id: string;
    decision: string;
    action_item?: string;
    assignee?: string;
  }>;
  created_at: string;
  updated_at: string;
} & Pick<RaRecord, "id">;

export type DealNote = {
  deal_id: Identifier;
  text: string;
  date: string;
  sales_id: Identifier;
  attachments?: AttachmentNote[];

  // This is defined for compatibility with `ContactNote`
  status?: undefined;
  tenant_id?: number;
} & Pick<RaRecord, "id">;

export type Tag = {
  id: number;
  name: string;
  color: string;
};

export type Role = {
  id: number;
  key: string;
  label: string;
  scope_default: string;
} & Pick<RaRecord, "id">;

export type Permission = {
  id: number;
  entity: string;
  action: string;
} & Pick<RaRecord, "id">;

export type RolePermission = {
  id: number;
  role_id: number;
  permission_id: number;
  scope: string;
} & Pick<RaRecord, "id">;

export type Tenant = {
  id: number;
  name: string; // e.g. "Goldland Contracting LLC"
  legal_name: string; // e.g. "Goldland Contracting LLC"
  domain: string; // e.g. "goldlandcontracting.com"
  branding: {
    light?: string;
    dark?: string;
  };
  settings: {
    allow_whatsapp: boolean;
    allow_email: boolean;
    default_priority: string;
  };
  active: boolean;
  created_at: string;
} & Pick<RaRecord, "id">;

export type TenantMembership = {
  id: number;
  user_id: string; // references auth.users(id)
  access_role_id?: number;
  tenant_id: number; // references public.tenants(id)
  role_id?: number; // references public.roles(id)
  department?: string;
  job_title?: string;
  status: string; // 'provisional', 'active', 'suspended', 'ended'
  is_temporary: boolean;
  reviewed_by?: number;
  reviewed_at?: string;
  effective_from: string;
  effective_to: string;
  created_at: string;
} & Pick<RaRecord, "id">;

export type Lead = {
  id: string;
  tenant_id?: number;
  contact_id?: Identifier | null;
  company_id?: Identifier;
  source: string;
  source_meta?: any;
  service?: string;
  project_type?: string;
  location?: string;
  owner_id?: Identifier;
  stage: string;
  priority: string;
  risk_flag?: {
    type: string;
    owner: string;
    mitigation: string;
  } | null;
  next_followup_at: string;
  estimated_value?: number;
  lost_reason?: string;
  junk_reason?: string;
  normalized_phone?: string;
  normalized_email?: string;
  created_by?: Identifier;
  updated_by?: Identifier;
  created_at: string;
  updated_at: string;
} & Pick<RaRecord, "id">;

export type LeadStageHistory = {
  id: number;
  lead_id: number;
  from_stage: string;
  to_stage: string;
  changed_by?: Identifier;
  changed_at: string;
  reason?: string;
  created_at: string;
} & Pick<RaRecord, "id">;

export type WorkflowTemplate = {
  id: number;
  tenant_id: number;
  service?: string;
  stages: Array<{
    name: string;
    stage: string;
    required: boolean;
  }>;
  created_at: string;
  updated_at: string;
} & Pick<RaRecord, "id">;

export type AutomationRule = {
  id: number;
  tenant_id: number;
  trigger: string;
  conditions?: any;
  actions?: any;
  is_active: boolean;
  created_at: string;
  created_by?: Identifier;
} & Pick<RaRecord, "id">;

export type WaIdMapping = {
  id: number;
  tenant_id: number;
  user_id: Identifier;
  whatsapp_number: string;
  wa_id: string;
  is_primary: boolean;
  consented_at: string;
  created_at: string;
  updated_at: string;
};

export type WaTemplate = {
  id: number;
  tenant_id: number;
  name: string;
  category: string;
  language?: string;
  namespace?: string;
  status: string;
  components?: any;
  approval_date?: string;
  approved_by?: Identifier;
  created_at: string;
  updated_at: string;
};

export type WaConsent = {
  id: number;
  tenant_id: number;
  user_id: Identifier;
  consented: boolean;
  consent_date: string;
  expiry_date?: string;
  channel: string;
  created_at: string;
  updated_at: string;
};

export type WaMessage = {
  id: string;
  tenant_id?: number;
  wa_id?: string;
  direction: "inbound" | "outbound";
  phone_number_id: Identifier;
  message_id: string; // Meta message UUID
  text?: string;
  media_url?: string;
  status: string;
  template_id?: number;
  consented: boolean;
  created_at: string;
  read_at?: string;
};

export type Document = {
  id: number;
  tenant_id?: number;
  drive_file_id: string;
  name: string;
  mime: string;
  linked_type?: string;
  linked_id?: Identifier;
  created_by?: Identifier;
  created_at: string;
  updated_at: string;
};

export type DocumentAccessLog = {
  id: number;
  tenant_id: number;
  document_id: number;
  user_id: Identifier;
  action: string; // 'upload', 'download', 'share', 'unshare'
  created_at: string;
};

export type Notification = {
  id: number;
  tenant_id?: number;
  user_id: Identifier;
  type: string; // 'task_due', 'lead_assigned', 'project_status', etc.
  title: string;
  message: string;
  related_id?: Identifier; // lead_id, project_id, task_id, etc.
  related_type?: string; // 'lead', 'project', 'task'
  read: boolean;
  created_at: string;
};

export type EngagementMetric = {
  id: number;
  tenant_id?: number;
  user_id: Identifier;
  role_family?: string;
  quality?: number;
  task_delivery?: number;
  collaboration?: number;
  reliability?: number;
  learning?: number;
  attendance?: number;
  month: string; // e.g. '2026-11'
  year: number;
  score?: number;
  max_score?: number;
  approved?: boolean;
  approved_by?: Identifier;
  approved_at?: string;
  hr_comments?: string;
  created_at: string;
  updated_at: string;
};

export type SearchResourceName =
  | "companies"
  | "contacts"
  | "deals"
  | "tasks"
  | "contact_notes"
  | "deal_notes"
  | "leads"
  | "projects"
  | "tenants"
  | "roles"
  | "permissions"
  | "role_permissions"
  | "engagement_metrics"
  | "notifications"
  | "task_comments"
  | "task_events"
  | "conversations"
  | "conversation_members"
  | "messages"
  | "message_links"
  | "issue_threads";

export type SearchResult = {
  resource: SearchResourceName;
  record_id: Identifier;
  title: string | null;
  subtitle: string | null;
  contact_id: Identifier | null;
  deal_id: Identifier | null;
  tenant_id?: number | null;
  date: string | null;
  content: string | null;
};

export type Conversation = {
  id: number;
  tenant_id: number;
  type: "dm" | "channel" | "project" | "issue" | "lead";
  name?: string;
  /** Lead this chat discusses (lead and converted-lead chats). */
  discussion_deal_id?: Identifier | null;
  /** Project this chat discusses. */
  discussion_project_id?: Identifier | null;
  description?: string;
  /** UI-only; not stored. */
  posting_policy?: "everyone" | "managers_only";
  archived_at?: string;
  created_at: string;
  last_activity?: string;
  last_message_at?: string;
  unread_count: number;
  project_name?: string;
  project_id?: Identifier;
  operating_company?: "goldland" | "abbadi" | "casavera" | "group";
  dm_user_id?: Identifier;
};

export type ConversationMember = {
  id: number;
  conversation_id: number;
  user_id: Identifier;
  tenant_id: number;
  role?: "admin" | "member";
  muted?: boolean;
  last_read_at?: string;
};

/** users holds the auth user ids of everyone who reacted. */
export type MessageReaction = {
  emoji: string;
  count: number;
  users: Identifier[];
};

export type Message = {
  id: number;
  /** Browser-only delivery state for optimistic messages. */
  delivery_status?: "pending" | "sent" | "failed";
  conversation_id: number;
  tenant_id?: number;
  sender_id: Identifier;
  sender_name?: string;
  sender_role?: string;
  sender_avatar?: string;
  body: string;
  reply_to?: number;
  edited_at?: string;
  deleted_at?: string;
  attachments: Array<{
    file_name: string;
    file_url: string;
    file_type: string;
    file_size?: string;
    /** Storage path, so a fresh link can be made after file_url expires. */
    file_path?: string;
    /** Set for private chat files; absent means the shared public bucket. */
    file_bucket?: string;
  }>;
  reactions?: MessageReaction[];
  project_ref?: string;
  project_id?: Identifier;
  created_at: string;
};

export type MessageLink = {
  id: number;
  message_id: number;
  target_type: "task" | "lead" | "project";
  target_id: number;
  created_at: string;
};

export type IssueThread = {
  id: number;
  conversation_id: number;
  reporter_id: Identifier;
  status: "open" | "resolved";
  resolved_by?: Identifier;
  resolved_at?: string;
  open_count: number;
  created_at: string;
};

export interface QuoteLineItem {
  id: string;
  description: string;
  unit: "SQM" | "L.S." | "NO" | "RMT" | "LOT" | "HOURS";
  quantity: number;
  unit_price: number;
  total: number;
}

export interface QuotePaymentMilestone {
  id: string;
  /** "percentage" (the default for older quotations) or a fixed amount. */
  type?: "percentage" | "fixed";
  percentage: number;
  fixed_amount?: number;
  description: string;
  /** Optional yyyy-mm-dd due date. */
  due_date?: string | null;
  /** Server-computed. */
  amount: number;
}

/** One entry of a quotation's scope of works or exclusions. */
export interface QuoteSectionItem {
  id: string;
  text: string;
  note?: string;
}

export interface QuoteTermsClause {
  id: string;
  text: string;
  /** Sub-points shown as a), b), c). */
  items?: string[];
}

/** The master terms content, as published and as frozen into a quotation. */
export interface QuoteTermsContent {
  introduction: string;
  preamble: string;
  clauses: QuoteTermsClause[];
  closing: string;
  signatory_name: string;
  signatory_title: string;
}

export type QuoteTermsSnapshot = QuoteTermsContent & { version: number };

export type QuotationTermsVersion = QuoteTermsContent & {
  id: number;
  tenant_id: number;
  version: number;
  status: "draft" | "published" | "archived";
  change_note: string | null;
  created_by: string | null;
  updated_by: string | null;
  published_by: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Quotation = {
  quote_number: string;
  tenant_id: number;
  operating_company: "goldland" | "abbadi" | "casavera";
  company_name: string;
  trn_number: string;
  client_id?: Identifier;
  client_name: string;
  client_company: string;
  client_phone?: string;
  client_email?: string;
  deal_id?: Identifier | null;
  project_id?: Identifier;
  project_name?: string | null;
  issue_date: string;
  valid_until: string;
  currency: "AED";
  status: "draft" | "sent" | "approved" | "rejected";
  line_items: QuoteLineItem[];
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total_amount: number;
  payment_milestones: QuotePaymentMilestone[];
  notes?: string;
  project_location?: string | null;
  project_category?: string | null;
  scope_title?: string | null;
  scope_style?: "bullet" | "numbered";
  scope_items?: QuoteSectionItem[];
  exclusion_items?: QuoteSectionItem[];
  /** Server-set on creation; never changes afterwards. */
  terms_version_id?: number | null;
  terms_snapshot?: QuoteTermsSnapshot | null;
  created_by?: Identifier;
  creator_name?: string;
  created_at: string;
  updated_at: string;
} & Pick<RaRecord, "id">;

export type Invoice = {
  invoice_number: string;
  /** Set by the server: a proforma until it is paid in full. */
  document_type?: "proforma" | "tax";
  /** The number it had as a proforma; kept on the tax invoice. */
  proforma_number?: string | null;
  /** The day it became a tax invoice */
  tax_invoice_date?: string | null;
  tenant_id: number;
  operating_company: "goldland" | "abbadi" | "casavera";
  company_name: string;
  trn_number: string;
  quotation_ref?: string | null;
  project_id?: Identifier | null;
  project_name?: string | null;
  client_name: string;
  client_company: string;
  /** The client's own Tax Registration Number (15 digits) */
  client_trn?: string | null;
  client_phone?: string;
  client_email?: string;
  issue_date: string;
  due_date: string;
  currency: "AED";
  status: "paid" | "partially_paid" | "pending" | "overdue";
  gross_amount: number;
  vat_rate: number;
  vat_amount: number;
  retention_rate: number;
  retention_amount: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_method?: "bank_transfer" | "cheque" | "card" | "cash";
  payment_reference?: string;
  payment_date?: string;
  bank_name?: string;
  bank_iban?: string;
  notes?: string;
} & Pick<RaRecord, "id">;

export type FeedPostComment = {
  id: string;
  author: string;
  text: string;
  created_at: string;
};

export type FeedPost = {
  author_name: string;
  author_role: string;
  author_avatar?: string;
  tenant_id?: number;
  type: "announcement" | "appreciation" | "milestone" | "deal";
  title: string;
  content: string;
  badge?:
    | "star_performer"
    | "fast_approvals"
    | "deal_closer"
    | "safety_champion"
    | "client_delight";
  recipient_name?: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
  comments?: FeedPostComment[];
} & Pick<RaRecord, "id">;

export type ActivityCompanyCreated = {
  type: typeof COMPANY_CREATED;
  company_id: Identifier;
  company: Company;
  sales_id: Identifier;
  date: string;
} & Pick<RaRecord, "id">;

export type ActivityContactCreated = {
  type: typeof CONTACT_CREATED;
  company_id: Identifier;
  sales_id?: Identifier;
  contact: Contact;
  date: string;
} & Pick<RaRecord, "id">;

export type ActivityContactNoteCreated = {
  type: typeof CONTACT_NOTE_CREATED;
  sales_id?: Identifier;
  contactNote: ContactNote;
  date: string;
} & Pick<RaRecord, "id">;

export type ActivityDealCreated = {
  type: typeof DEAL_CREATED;
  company_id: Identifier;
  sales_id?: Identifier;
  deal: Deal;
  date: string;
};

export type ActivityDealNoteCreated = {
  type: typeof DEAL_NOTE_CREATED;
  sales_id?: Identifier;
  dealNote: DealNote;
  date: string;
};

export type Activity = RaRecord &
  (
    | ActivityCompanyCreated
    | ActivityContactCreated
    | ActivityContactNoteCreated
    | ActivityDealCreated
    | ActivityDealNoteCreated
  );

export interface RAFile {
  src: string;
  title: string;
  path?: string;
  /** Set for private files, which open through a short-lived link. */
  bucket?: string;
  rawFile: File;
  type?: string;
}

export type AttachmentNote = RAFile;

export interface LabeledValue {
  value: string;
  label: string;
}

export type DealStage = LabeledValue;

export interface NoteStatus extends LabeledValue {
  color: string;
}

export interface ContactGender {
  value: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export type SearchResourceNameV2 =
  | "companies"
  | "contacts"
  | "deals"
  | "tasks"
  | "contact_notes"
  | "deal_notes"
  | "leads"
  | "projects"
  | "tenants"
  | "roles"
  | "permissions"
  | "role_permissions"
  | "engagement_metrics"
  | "notifications";

export type Task = {
  id: Identifier;
  contact_id?: Identifier | null; // nullable: tasks can link to lead, project, or nothing
  tenant_id?: number; // optional: populated by RLS; fakerest demo data may not include it
  lead_id?: Identifier;
  project_id?: Identifier;
  creator_id?: Identifier;
  owner_id?: Identifier;
  sales_id?: Identifier;
  status?: "pending" | "in_progress" | "completed" | "on_hold";
  hold_reason?: string;
  carried_over_count?: number;
  operating_company?: "goldland" | "abbadi" | "casavera";
  project_name?: string;
  assignee_name?: string;
  task_date?: string;
  type?: string;
  text: string;
  due_date?: string | null;
  done_date?: string | null;
  priority?: string; // 'normal' | 'high' | 'urgent' | 'critical'
  checklist?: any; // default '[]'::jsonb
  remind_at?: string;
  escalate_at?: string;
  source_message_id?: number;
  created_at?: string;
} & Pick<RaRecord, "id">;

export type DailyReport = {
  id: Identifier;
  user_id: Identifier;
  user_name: string;
  user_role?: string;
  operating_company: "goldland" | "abbadi" | "casavera";
  report_date: string; // YYYY-MM-DD
  status: "draft" | "submitted";
  summary: string;
  blockers?: string;
  submitted_at: string;
  tasks_completed_count: number;
  tasks_pending_count: number;
  tasks_on_hold_count: number;
} & Pick<RaRecord, "id">;

export type TaskComment = {
  id: number;
  task_id: number;
  user_id: Identifier;
  text: string;
  created_at: string;
};

export type TaskEvent = {
  id: number;
  task_id: number;
  user_id?: Identifier;
  type: string; // 'status_changed', 'priority_changed', 'reminder_fired', etc.
  description?: string;
  created_at: string;
};

export type InitState = {
  is_initialized: boolean;
};

export type CrmDataProvider = {
  getList: <T = any>(
    resource: string,
    params: any,
  ) => Promise<{ data: T[]; total: number }>;
  getOne: <T = any>(resource: string, params: any) => Promise<T | null>;
  create: <T = any>(resource: string, params: any) => Promise<T>;
  update: <T = any>(resource: string, params: any) => Promise<T>;
  delete: <T = any>(resource: string, params: any) => Promise<T>;
  getApiUrl: () => string;
  getAuthHeaders: () => Record<string, string>;
};
