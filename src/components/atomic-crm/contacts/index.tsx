import { lazyNamed } from "../misc/lazyNamed";
import type { Contact } from "../types";

export default {
  list: lazyNamed(() => import("./ContactList"), "ContactList"),
  show: lazyNamed(() => import("./ContactShow"), "ContactShow"),
  edit: lazyNamed(() => import("./ContactEdit"), "ContactEdit"),
  create: lazyNamed(() => import("./ContactCreate"), "ContactCreate"),
  recordRepresentation: (record: Contact) =>
    record?.first_name + " " + record?.last_name,
};
