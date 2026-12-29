import { lazyNamed } from "../misc/lazyNamed";

export type { Lead } from "@/components/atomic-crm/types";

export default {
  list: lazyNamed(() => import("./LeadList"), "LeadList"),
  show: lazyNamed(() => import("./LeadShow"), "LeadShow"),
  create: lazyNamed(() => import("./LeadCreate"), "LeadCreate"),
};
