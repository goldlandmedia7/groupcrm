import { lazy } from "react";

export default {
  list: lazy(() => import("./ProjectList")),
  show: lazy(() => import("./ProjectShow")),
};
