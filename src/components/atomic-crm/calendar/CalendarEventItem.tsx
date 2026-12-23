import { Link } from "react-router";
import { cn } from "@/lib/utils";
import { KIND_DOT, eventTime, type CalendarEvent } from "./calendarEvents";

interface CalendarEventItemProps {
  event: CalendarEvent;
  /** Compact chip for the month grid; full row for lists. */
  compact?: boolean;
}

export function CalendarEventItem({ event, compact }: CalendarEventItemProps) {
  const time = eventTime(event);
  return (
    <Link
      to={event.href}
      title={`${time} · ${event.title}`}
      className={cn(
        "flex min-w-0 items-center gap-1.5 rounded-md hover:bg-muted",
        compact ? "px-1 py-0.5 text-[11px]" : "px-2 py-1.5 text-sm",
        event.isDone && "text-muted-foreground line-through",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0 rounded-full", KIND_DOT[event.kind])}
      />
      {!event.allDay && (
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {time}
        </span>
      )}
      <span className="truncate">{event.title}</span>
      {!compact && event.allDay && (
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          All day
        </span>
      )}
    </Link>
  );
}
