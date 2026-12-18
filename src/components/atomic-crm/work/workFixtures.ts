import type { WorkTask } from "./workTypes";

export const ME = "00000000-0000-4000-8000-0000000000a1";
export const MANAGER = "00000000-0000-4000-8000-0000000000b2";

/** A task assigned to ME by MANAGER, due in the future. */
export const buildTask = (overrides: Partial<WorkTask> = {}): WorkTask => ({
  id: 1,
  tenant_id: 1,
  text: "Send revised quotation",
  description: null,
  status: "todo",
  priority: "normal",
  due_date: "2030-01-01T14:00:00.000Z",
  assignee_user_id: ME,
  assigned_by: MANAGER,
  contact_id: null,
  project_id: null,
  deal_id: null,
  lead_id: null,
  review_required: false,
  hold_reason: null,
  review_comment: null,
  started_at: null,
  completed_at: null,
  recurrence_id: null,
  created_at: "2026-12-18T06:00:00.000Z",
  updated_at: "2026-12-18T06:00:00.000Z",
  ...overrides,
});
