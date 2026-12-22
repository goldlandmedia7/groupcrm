import type { Identifier } from "ra-core";
import { useGetOne } from "ra-core";
import type { Sale } from "../types";

/** The real person leading a project (projects.engineer_id is a sales id). */
export function ProjectLeadName({ leadId }: { leadId?: Identifier | null }) {
  const { data, isPending, error } = useGetOne<Sale>(
    "sales",
    { id: leadId ?? 0 },
    { enabled: leadId != null },
  );
  if (leadId == null) return <>Not assigned</>;
  if (isPending) return <>…</>;
  if (error || !data) return <>Not available</>;
  return (
    <>
      {data.first_name} {data.last_name}
    </>
  );
}
