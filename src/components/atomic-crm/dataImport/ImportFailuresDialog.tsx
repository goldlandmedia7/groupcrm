import { useTranslate } from "ra-core";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import type { ImportFailure } from "../misc/usePapaParse";
import { groupFailures } from "./groupFailures";

// Line numbers listed per reason before summarising the rest.
const MAX_LISTED_LINES = 12;

const describeLines = (lines: number[]) => {
  const listed = lines.slice(0, MAX_LISTED_LINES).join(", ");
  const more = lines.length - MAX_LISTED_LINES;
  return more > 0 ? `${listed} and ${more} more` : listed;
};

/** Explains, after an import, which CSV lines were not imported and why. */
export const ImportFailuresDialog = ({
  failures,
  errorCount,
  onClose,
}: {
  failures: ImportFailure[];
  errorCount: number;
  onClose(): void;
}) => {
  const translate = useTranslate();
  const groups = groupFailures(failures);

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {translate("crm.data_import.failures.title", {
              _: "Some rows were not imported",
            })}
          </DialogTitle>
          <DialogDescription>
            {translate("crm.data_import.failures.description", {
              errorCount,
              _: `${errorCount} row(s) were skipped. Fix them in the file and import only those rows again; the others are already saved.`,
            })}
          </DialogDescription>
        </DialogHeader>

        <ul className="flex max-h-80 flex-col gap-3 overflow-y-auto text-sm">
          {groups.map(({ message, lines }) => (
            <li
              key={message}
              className="rounded-md border border-destructive/30 bg-destructive/5 p-3"
            >
              <p className="font-medium text-foreground">{message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {translate("crm.data_import.failures.lines", {
                  count: lines.length,
                  lines: describeLines(lines),
                  _: `${lines.length} row(s), file line ${describeLines(lines)}`,
                })}
              </p>
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button onClick={onClose}>
            {translate("ra.action.close", { _: "Close" })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
