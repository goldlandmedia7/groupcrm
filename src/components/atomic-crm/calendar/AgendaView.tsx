import { format, isToday, parseISO } from "date-fns";
import { CalendarEventItem } from "./CalendarEventItem";
import type { CalendarEvent } from "./calendarEvents";

interface AgendaViewProps {
  /** Events per day ("yyyy-MM-dd"), already limited to the month shown. */
  byDay: Map<string, CalendarEvent[]>;
}

export function AgendaView({ byDay }: AgendaViewProps) {
  const days = [...byDay.keys()].sort();
  if (days.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        Nothing scheduled this month.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {days.map((key) => {
        const day = parseISO(key);
        return (
          <section key={key} aria-label={format(day, "EEEE d MMMM")}>
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
              {format(day, "EEE d MMM")}
              {isToday(day) && (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                  Today
                </span>
              )}
            </h2>
            <div className="space-y-0.5 rounded-xl border border-border p-1">
              {(byDay.get(key) ?? []).map((event) => (
                <CalendarEventItem key={event.id} event={event} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
