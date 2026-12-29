import { ChevronDown, Clock } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { ShiftClock } from "../shifts/ShiftClock";
import { formatTimer, secondsOf, shiftState } from "../shifts/shiftTime";
import { useNow, useOpenShift } from "../shifts/useShifts";
import { useWorkContext } from "../work/useWorkData";

const TONES = {
  working:
    "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  break:
    "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  finished: "",
  review: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300",
};

/** The person's own shift clock. Hours are saved in the database. */
export const WorktimeTrackerWidget = () =>
  isSupabaseBackendAvailable() ? <LiveWorktimeTracker /> : null;

function LiveWorktimeTracker() {
  const context = useWorkContext();
  const { data: shift } = useOpenShift(context.userId);
  const now = useNow(!!shift);
  const state = shift ? shiftState(shift, now) : null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Shift clock"
            className={cn(
              "flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium hover:bg-muted md:h-8",
              state && TONES[state],
            )}
          />
        }
      >
        <Clock className="size-3.5 shrink-0" />
        <span className="font-mono font-semibold tabular-nums">
          {shift ? formatTimer(secondsOf([shift], "work", now)) : "Clock in"}
        </span>
        <ChevronDown className="size-3 shrink-0 opacity-60" />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-80 p-4">
        <ShiftClock context={context} />
      </PopoverContent>
    </Popover>
  );
}
