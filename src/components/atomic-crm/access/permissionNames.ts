/**
 * Plain names for permission keys ("deals.list" -> "Leads · See list"), so no
 * screen shows a raw key. Page names follow the menu, not the table names.
 */
const MODULE_NAMES: Record<string, string> = {
  audit: "Audit log",
  calls: "Calls",
  changelog: "Changelog",
  companies: "Organizations",
  configuration: "Settings",
  contact_notes: "Contact notes",
  contacts: "Contacts",
  conversations: "Chats and channels",
  daily_reports: "Daily reports",
  deal_notes: "Lead notes",
  deals: "Leads",
  feed_posts: "Feed",
  invoices: "Invoices",
  leads: "Lead inbox",
  meetings: "Meetings",
  messages: "Messages",
  "my-day": "My Day",
  performance: "Performance",
  portals: "Authority portals",
  projects: "Projects",
  quotations: "Quotation records",
  quotes: "Quotes",
  roles: "Roles",
  sales: "Team profiles",
  tags: "Tags",
  tasks: "Tasks",
  users: "Users",
};

const ACTION_NAMES: Record<string, string> = {
  list: "See list",
  show: "Open",
  view: "View records",
  create: "Add",
  edit: "Change",
  delete: "Delete",
  export: "Export",
  manage: "Full control",
};

const titleCase = (words: string): string =>
  words.charAt(0).toUpperCase() + words.slice(1);

/** "deals" -> "Leads", unknown modules -> "Site visits" from "site_visits". */
export const moduleName = (module: string): string =>
  MODULE_NAMES[module] ?? titleCase(module.replace(/[_-]/g, " "));

/** "list" -> "See list", unknown actions are shown as written. */
export const actionName = (action: string): string =>
  ACTION_NAMES[action] ?? titleCase(action.replace(/[_-]/g, " "));

/** "deals.list" -> "Leads · See list". */
export const permissionName = (key: string): string => {
  const [module, action = ""] = key.split(".");
  return action
    ? `${moduleName(module)} · ${actionName(action)}`
    : moduleName(module);
};
