import { useQuery } from "@tanstack/react-query";
import { downloadCSV } from "ra-core";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { personName, type WorkPerson } from "../work/workTypes";
import { listShiftTotals, type ShiftTotal } from "./shiftApi";
import { formatHours, monthRange, toCsv } from "./shiftTime";
import { SHIFT_KEY } from "./useShifts";

const projectLabel = (row: ShiftTotal): string =>
  row.project_id ? (row.project_name ?? "Another project") : "General work";

const hours = (seconds: number): string => (seconds / 3600).toFixed(2);

interface ShiftMonthProps {
  tenantId: number | null;
  month: string;
  byId: Map<string, WorkPerson>;
}

/** Hours per person for a month, split by project, with an Excel download. */
export function ShiftMonth({ tenantId, month, byId }: ShiftMonthProps) {
  const { from, to } = monthRange(month);
  const { data = [], error } = useQuery({
    queryKey: [...SHIFT_KEY, "totals", tenantId, from, to],
    queryFn: () => listShiftTotals(tenantId, from, to),
    meta: { persist: false },
  });
  const nameOf = (userId: string) => personName(byId.get(userId));
  const people = data
    .filter((row) => row.is_total)
    .sort((a, b) => nameOf(a.user_id).localeCompare(nameOf(b.user_id)));
  const projectsOf = (userId: string) =>
    data
      .filter(
        (row) =>
          !row.is_total && row.user_id === userId && row.work_seconds > 0,
      )
      .sort((a, b) => b.work_seconds - a.work_seconds);

  const download = () =>
    downloadCSV(
      toCsv([
        [
          "Employee",
          "Project",
          "Days",
          "Worked hours",
          "Break hours",
          "Shifts to correct",
        ],
        ...people.flatMap((person) => [
          ...projectsOf(person.user_id).map((row) => [
            nameOf(row.user_id),
            projectLabel(row),
            row.days,
            hours(row.work_seconds),
            "",
            "",
          ]),
          [
            nameOf(person.user_id),
            "TOTAL",
            person.days,
            hours(person.work_seconds),
            hours(person.break_seconds),
            person.needs_review,
          ],
        ]),
      ]),
      `shift-hours-${month}`,
    );

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error.message}
      </p>
    );
  }
  if (!people.length) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        No shifts recorded in this month.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <Button variant="outline" className="h-10" onClick={download}>
        <Download className="mr-2 size-4" /> Download for Excel
      </Button>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employee</TableHead>
              <TableHead>Days</TableHead>
              <TableHead>Worked</TableHead>
              <TableHead>Break</TableHead>
              <TableHead>To correct</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.user_id}>
                <TableCell className="whitespace-normal">
                  <p className="font-medium">{nameOf(person.user_id)}</p>
                  <p className="text-xs text-muted-foreground">
                    {projectsOf(person.user_id)
                      .map(
                        (row) =>
                          `${projectLabel(row)} ${formatHours(row.work_seconds)}`,
                      )
                      .join(" · ")}
                  </p>
                </TableCell>
                <TableCell>{person.days}</TableCell>
                <TableCell className="font-semibold tabular-nums">
                  {formatHours(person.work_seconds)}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatHours(person.break_seconds)}
                </TableCell>
                <TableCell>{person.needs_review || "–"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Shifts without a clock-out count no hours until they are corrected.
      </p>
    </div>
  );
}
