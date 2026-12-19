import { Link } from "react-router";
import { Copy } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { DuplicateMatch } from "./duplicateApi";

const TYPE_LABEL: Record<DuplicateMatch["recordType"], string> = {
  lead: "Lead",
  contact: "Contact",
};

const pathFor = (match: DuplicateMatch): string | null =>
  match.canOpen && match.recordId != null
    ? `/${match.recordType === "lead" ? "leads" : "contacts"}/${match.recordId}/show`
    : null;

interface DuplicateWarningProps {
  matches: DuplicateMatch[];
}

/**
 * Lists leads and contacts that already use the typed phone or email.
 * Records the person may not open appear only as "exists, owned by someone
 * else", without a name or a link.
 */
export const DuplicateWarning = ({ matches }: DuplicateWarningProps) => {
  if (matches.length === 0) return null;
  const hidden = matches.filter((match) => !match.canOpen);
  const visible = matches.filter((match) => match.canOpen);

  return (
    <Alert
      role="status"
      aria-label="Possible duplicates"
      className="border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <Copy className="h-4 w-4" />
      <AlertTitle>
        {matches.length === 1
          ? "This phone or email is already in the CRM"
          : `This phone or email is already on ${matches.length} records`}
      </AlertTitle>
      <AlertDescription>
        <ul className="mt-1 space-y-1 text-sm">
          {visible.map((match) => {
            const path = pathFor(match);
            const name =
              match.label ||
              `${TYPE_LABEL[match.recordType]} #${match.recordId}`;
            return (
              <li key={`${match.recordType}-${match.recordId}`}>
                {TYPE_LABEL[match.recordType]}:{" "}
                {path ? (
                  <Link
                    to={path}
                    className="font-medium underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {name}
                  </Link>
                ) : (
                  name
                )}
                {match.ownerName ? ` · owned by ${match.ownerName}` : ""} · same{" "}
                {match.matchedOn}
              </li>
            );
          })}
          {hidden.length > 0 && (
            <li>
              {hidden.length === 1
                ? `1 record you cannot open (same ${hidden[0].matchedOn}) belongs to a colleague.`
                : `${hidden.length} records you cannot open belong to colleagues.`}{" "}
              Ask your manager before adding it again.
            </li>
          )}
        </ul>
        <p className="mt-2 text-xs">
          You can still save if this is a different person.
        </p>
      </AlertDescription>
    </Alert>
  );
};
