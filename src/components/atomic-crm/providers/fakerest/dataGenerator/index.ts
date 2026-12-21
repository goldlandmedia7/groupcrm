import { finalize } from "./finalize";
import { generateSales } from "./sales";
import { generateTags } from "./tags";
import type { Db } from "./types";

/**
 * Clean workspace database initializer.
 * Seeds only the authenticated staff directory (sales), system tags, and
 * configuration. All business records (leads, projects, tasks, contacts,
 * companies, quotes, invoices, messages, meetings) start completely empty
 * so everything is created dynamically in real time.
 */
export default (): Db => {
  const db = {} as Db;
  db.sales = generateSales(db);
  db.tags = generateTags(db);
  db.companies = [];
  db.contacts = [];
  db.contact_notes = [];
  db.deals = [];
  db.deal_notes = [];
  db.projects = [];
  db.project_notes = [];
  db.meetings = [];
  db.meeting_participants = [];
  db.tenant_memberships = [];
  db.tasks = [];
  db.daily_reports = [];
  db.task_comments = [];
  db.task_events = [];
  db.conversations = [];
  db.conversation_members = [];
  db.messages = [];
  db.message_links = [];
  db.issue_threads = [];
  db.quotations = [];
  db.invoices = [];
  db.feed_posts = [];
  db.configuration = [
    {
      id: 1,
      config: {} as Db["configuration"][number]["config"],
    },
  ];
  finalize(db);

  return db;
};
