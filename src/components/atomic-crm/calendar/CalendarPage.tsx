import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  addMonths,
  endOfMonth,
  format,
  isValid,
  parse,
  startOfMonth,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { AgendaView } from "./AgendaView";
import {
  CALENDAR_KINDS,
  KIND_DOT,
  KIND_LABELS,
  dayKey,
  groupByDay,
  monthGridRange,
  type CalendarEventKind,
} from "./calendarEvents";
import { MonthView } from "./MonthView";
import { useCalendarEvents, type CalendarScope } from "./useCalendarEvents";

type CalendarView = "month" | "agenda";

const isKind = (value: string): value is CalendarEventKind =>
  (CALENDAR_KINDS as readonly string[]).includes(value);

/** Month, view, scope and types live in the URL so a view can be shared or reloaded. */
function useCalendarParams() {
  const [params, setParams] = useSearchParams();
  const isMobile = useIsMobile();
  const monthParam = params.get("month") ?? "";
  const month = useMemo(() => {
    const parsed = parse(monthParam, "yyyy-MM", new Date());
    return startOfMonth(isValid(parsed) ? parsed : new Date());
  }, [monthParam]);
  const view: CalendarView =
    params.get("view") === "month" || params.get("view") === "agenda"
      ? (params.get("view") as CalendarView)
      : isMobile
        ? "agenda"
        : "month";
  const scope: CalendarScope = params.get("scope") === "all" ? "all" : "mine";
  const typesParam = params.get("types");
  // Stable between renders so the calendar data is not rebuilt each time.
  const kinds = useMemo(
    () =>
      new Set<CalendarEventKind>(
        typesParam === null
          ? CALENDAR_KINDS
          : typesParam.split(",").filter(isKind),
      ),
    [typesParam],
  );
  const set = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );
  return { month, view, scope, kinds, set };
}

export const CalendarPage = () => {
  const { month, view, scope, kinds, set } = useCalendarParams();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const range = useMemo(() => monthGridRange(month), [month]);
  const { events, isPending, hasError, allowedKinds } = useCalendarEvents({
    ...range,
    scope,
    kinds,
  });

  const byDay = useMemo(() => {
    if (view === "month") return groupByDay(events);
    // The agenda lists only the month itself, not the neighbouring grid days.
    const first = dayKey(month);
    const last = dayKey(endOfMonth(month));
    return groupByDay(
      events.filter((e) => dayKey(e.start) >= first && dayKey(e.start) <= last),
    );
  }, [events, view, month]);

  const goToMonth = (next: Date) => {
    setSelectedDay(null);
    set("month", format(next, "yyyy-MM"));
  };
  const toggleKind = (kind: CalendarEventKind) => {
    const next = new Set(kinds);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    set("types", CALENDAR_KINDS.filter((k) => next.has(k)).join(","));
  };

  return (
    <div className="w-full space-y-4 pb-12">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <h1 className="max-md:flex-1 md:min-w-40 text-xl font-bold tracking-tight md:text-2xl">
            {format(month, "MMMM yyyy")}
          </h1>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={() => goToMonth(addMonths(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={() => goToMonth(addMonths(month, 1))}
          >
            <ChevronRight />
          </Button>
          <Button variant="outline" onClick={() => goToMonth(new Date())}>
            Today
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="View"
            value={view}
            options={[
              ["month", "Month"],
              ["agenda", "Agenda"],
            ]}
            onChange={(value) => set("view", value)}
          />
          <Segmented
            label="Whose items"
            value={scope}
            options={[
              ["mine", "Mine"],
              ["all", "Everyone I can see"],
            ]}
            onChange={(value) => set("scope", value)}
          />
        </div>
      </div>

      <div
        role="group"
        aria-label="Item types"
        className="flex flex-wrap gap-2"
      >
        {allowedKinds.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={kinds.has(kind)}
            onClick={() => toggleKind(kind)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors max-md:min-h-9",
              kinds.has(kind)
                ? "border-border bg-background"
                : "border-dashed text-muted-foreground opacity-60",
            )}
          >
            <span className={cn("size-2 rounded-full", KIND_DOT[kind])} />
            {KIND_LABELS[kind]}
          </button>
        ))}
      </div>

      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          Some items could not be loaded. What is shown may be incomplete; try
          again in a moment.
        </p>
      )}
      {isPending ? (
        <p className="text-sm text-muted-foreground">Loading the calendar...</p>
      ) : view === "month" ? (
        <MonthView
          month={month}
          byDay={byDay}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
        />
      ) : (
        <AgendaView byDay={byDay} />
      )}
    </div>
  );
};

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center rounded-lg border border-border/60 bg-muted/60 p-1 text-xs"
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-md px-2.5 py-1 font-medium transition-colors max-md:min-h-9 max-md:px-3",
            value === option
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export default CalendarPage;
