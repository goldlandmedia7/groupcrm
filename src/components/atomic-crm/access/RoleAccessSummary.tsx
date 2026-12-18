import { ShieldAlert } from "lucide-react";

import {
  describeModuleAccess,
  grantsAdminPowers,
  summarizeGrants,
  type GrantLike,
} from "./roleSummary";

/** Plain-language list of what a set of permissions lets someone do. */
export function RoleAccessSummary({
  grants,
  title = "This person will be able to",
}: {
  grants: GrantLike[];
  title?: string;
}) {
  const modules = summarizeGrants(grants);
  return (
    <section
      aria-label="Access summary"
      className="rounded-md border bg-muted/30 p-3 text-sm"
    >
      <p className="font-medium">{title}</p>
      {grantsAdminPowers(grants) && (
        <p className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
          <ShieldAlert className="size-3.5" />
          Manage users and access. Two-step login is required.
        </p>
      )}
      {modules.length ? (
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
          {modules.map((module) => (
            <li key={module.module} className="flex justify-between gap-3">
              <span>{module.label}</span>
              <span className="text-right text-muted-foreground">
                {describeModuleAccess(module)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-muted-foreground">Nothing yet: no access.</p>
      )}
    </section>
  );
}
