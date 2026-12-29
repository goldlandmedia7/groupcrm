import { lazyNamed } from "../misc/lazyNamed";

export default {
  list: lazyNamed(() => import("./CompanyList"), "CompanyList"),
  create: lazyNamed(() => import("./CompanyCreate"), "CompanyCreate"),
  edit: lazyNamed(() => import("./CompanyEdit"), "CompanyEdit"),
  show: lazyNamed(() => import("./CompanyShow"), "CompanyShow"),
};
