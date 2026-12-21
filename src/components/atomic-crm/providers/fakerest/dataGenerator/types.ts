import type {
  Company,
  Contact,
  ContactNote,
  Conversation,
  ConversationMember,
  DailyReport,
  Deal,
  DealNote,
  IssueThread,
  Meeting,
  MeetingParticipantRecord,
  ProjectNote,
  TenantMembership,
  Message,
  MessageLink,
  Project,
  Quotation,
  Invoice,
  FeedPost,
  Sale,
  Tag,
  Task,
  TaskComment,
  TaskEvent,
} from "../../../types";
import type { ConfigurationContextValue } from "../../../root/ConfigurationContext";

export type { TaskComment, TaskEvent };

export interface Db {
  companies: Company[];
  contacts: Contact[];
  contact_notes: ContactNote[];
  deals: Deal[];
  deal_notes: DealNote[];
  projects: Project[];
  project_notes: ProjectNote[];
  meetings: Meeting[];
  meeting_participants: MeetingParticipantRecord[];
  tenant_memberships: TenantMembership[];
  sales: Sale[];
  tags: Tag[];
  tasks: Task[];
  daily_reports: DailyReport[];
  task_comments: TaskComment[];
  task_events: TaskEvent[];
  conversations: Conversation[];
  conversation_members: ConversationMember[];
  messages: Message[];
  message_links: MessageLink[];
  issue_threads: IssueThread[];
  quotations: Quotation[];
  invoices: Invoice[];
  feed_posts: FeedPost[];
  configuration: Array<{ id: number; config: ConfigurationContextValue }>;
}
