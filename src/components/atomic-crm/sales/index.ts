import { lazyNamed } from "../misc/lazyNamed";
import type { Sale } from "../types";

export default {
  list: lazyNamed(() => import("./SalesList"), "SalesList"),
  create: lazyNamed(() => import("./SalesCreate"), "SalesCreate"),
  edit: lazyNamed(() => import("./SalesEdit"), "SalesEdit"),
  recordRepresentation: (record: Sale) =>
    `${record.first_name} ${record.last_name}`,
};
