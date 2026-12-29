import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAssignablePeople, type WorkContext } from "../work/useWorkData";
import { ShiftClock } from "./ShiftClock";
import { ShiftDay } from "./ShiftDay";
import { ShiftMonth } from "./ShiftMonth";
import { listShiftPeople } from "./shiftApi";
import { dubaiToday } from "./shiftTime";
import { SHIFT_KEY } from "./useShifts";

/**
 * Shift hours. Employees see their own; managers also see their team, and
 * company administrators the whole company (decided by the database).
 */
export function ShiftsView({ context }: { context: WorkContext }) {
  const today = dubaiToday();
  const [mode, setMode] = useState<"day" | "month">("day");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const { byId } = useAssignablePeople(context.workTenantId);
  const tenantIds = context.tenantId
    ? [context.tenantId]
    : context.companies.map((company) => company.id);
  const people = useQuery({
    queryKey: [...SHIFT_KEY, "people", tenantIds],
    queryFn: () => listShiftPeople(tenantIds),
    staleTime: 60_000,
    meta: { persist: false },
  });

  return (
    <section className="space-y-5">
      <div className="max-w-md rounded-lg border bg-card p-4">
        <ShiftClock context={context} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["day", "month"] as const).map((item) => (
          <Button
            key={item}
            variant={mode === item ? "default" : "outline"}
            className="h-10"
            aria-pressed={mode === item}
            onClick={() => setMode(item)}
          >
            {item === "day" ? "Day" : "Month"}
          </Button>
        ))}
        {mode === "day" ? (
          <Input
            type="date"
            aria-label="Day"
            className="h-10 w-44"
            value={day}
            max={today}
            onChange={(event) => setDay(event.target.value || today)}
          />
        ) : (
          <Input
            type="month"
            aria-label="Month"
            className="h-10 w-44"
            value={month}
            max={today.slice(0, 7)}
            onChange={(event) =>
              setMonth(event.target.value || today.slice(0, 7))
            }
          />
        )}
      </div>
      {people.error && (
        <p role="alert" className="text-sm text-destructive">
          {people.error.message}
        </p>
      )}
      {mode === "day" ? (
        <ShiftDay
          context={context}
          day={day}
          people={people.data ?? []}
          byId={byId}
        />
      ) : (
        <ShiftMonth tenantId={context.tenantId} month={month} byId={byId} />
      )}
    </section>
  );
}
