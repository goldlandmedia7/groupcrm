import { format, isSameMonth, isToday, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { CalendarEventItem } from "./CalendarEventItem";
import { dayKey, monthGridDays, type CalendarEvent } from "./calendarEvents";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_DAY = 3;

interface MonthViewProps {
  month: Date;
  byDay: Map<string, CalendarEvent[]>;
  selectedDay: string | null;
  onSelectDay: (key: string) => void;
}

export function MonthView({
  month,
  byDay,
  selectedDay,
  onSelectDay,
}: MonthViewProps) {
  const days = monthGridDays(month);
  const selectedEvents = selectedDay ? (byDay.get(selectedDay) ?? []) : [];

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-semibold text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day} className="p-2">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = dayKey(day);
            const events = byDay.get(key) ?? [];
            const hidden = events.length - MAX_PER_DAY;
            return (
              <div
                key={key}
                className={cn(
                  "min-h-28 min-w-0 border-b border-r border-border/60 p-1",
                  !isSameMonth(day, month) && "bg-muted/30",
                  selectedDay === key && "ring-2 ring-inset ring-primary",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectDay(key)}
                  aria-label={`${format(day, "EEEE d MMMM")}, ${events.length} ${events.length === 1 ? "item" : "items"}`}
                  className={cn(
                    "mb-1 flex size-6 items-center justify-center rounded-full text-xs hover:bg-muted",
                    !isSameMonth(day, month) && "text-muted-foreground",
                    isToday(day) &&
                      "bg-primary font-bold text-primary-foreground hover:bg-primary",
                  )}
                >
                  {format(day, "d")}
                </button>
                <div className="space-y-0.5">
                  {events.slice(0, MAX_PER_DAY).map((event) => (
                    <CalendarEventItem key={event.id} event={event} compact />
                  ))}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectDay(key)}
                      className="px-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      +{hidden} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selectedDay && (
        <section
          aria-label="Selected day"
          className="rounded-xl border border-border p-3"
        >
          <h2 className="mb-2 text-sm font-semibold">
            {format(parseISO(selectedDay), "EEEE d MMMM yyyy")}
          </h2>
          {selectedEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
          ) : (
            <div className="space-y-0.5">
              {selectedEvents.map((event) => (
                <CalendarEventItem key={event.id} event={event} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
