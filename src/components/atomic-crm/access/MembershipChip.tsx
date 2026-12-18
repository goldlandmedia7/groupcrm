import type { UserRow } from "./accessApi";
import { membershipState } from "./lifecycleSchemas";

const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });

/** One company membership: company, role, and whether it is temporary or ended. */
export function MembershipChip({
  membership,
  companyName,
}: {
  membership: UserRow["memberships"][number];
  companyName: string;
}) {
  const state = membershipState(membership);
  const tone =
    state.kind === "ended"
      ? "bg-muted/50 text-muted-foreground line-through"
      : state.kind === "temporary" && state.endsSoon
        ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
        : "bg-muted";
  const suffix =
    state.kind === "ended"
      ? " · Ended"
      : state.kind === "temporary"
        ? ` · ${state.endsSoon ? "Ends" : "Until"} ${shortDate(state.until)}`
        : state.kind === "scheduled"
          ? ` · Starts ${shortDate(state.from)}`
          : membership.is_default
            ? " · Default"
            : "";
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs ${tone}`}>
      {companyName} · {membership.access_role?.label || "No role"}
      {suffix}
    </span>
  );
}
