import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Phone, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  callableName,
  listCallablePeople,
  requestCall,
  type CallMode,
  type CallablePerson,
} from "./callsApi";

interface CallSomeoneDialogProps {
  onClose: () => void;
}

const matches = (person: CallablePerson, search: string): boolean => {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [
    callableName(person),
    person.email,
    person.role_label,
    person.tenant_name,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle));
};

/** Pick a colleague and ring them; lists only people you may call. */
export function CallSomeoneDialog({ onClose }: CallSomeoneDialogProps) {
  const [search, setSearch] = useState("");
  const people = useQuery({
    queryKey: ["callable-people"],
    queryFn: listCallablePeople,
    staleTime: 60_000,
  });
  const shown = (people.data ?? []).filter((person) => matches(person, search));

  const call = (person: CallablePerson, mode: CallMode) => {
    onClose();
    requestCall({
      calleeId: person.user_id,
      calleeName: callableName(person),
      mode,
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Call a colleague</DialogTitle>
          <DialogDescription>
            Their screen rings right away. They can accept or decline.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search people"
          placeholder="Search by name, role or company"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoFocus
        />
        {people.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading people…</p>
        ) : people.isError ? (
          <p className="text-sm text-destructive">
            {people.error instanceof Error
              ? people.error.message
              : "Could not load the people you can call"}
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {search ? "Nobody matches." : "There is nobody you can call yet."}
          </p>
        ) : (
          <ul className="space-y-1" aria-label="People you can call">
            {shown.map((person) => {
              const name = callableName(person);
              return (
                <li
                  key={person.user_id}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[person.role_label, person.tenant_name]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Voice call ${name}`}
                      onClick={() => call(person, "audio")}
                    >
                      <Phone className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Video call ${name}`}
                      onClick={() => call(person, "video")}
                    >
                      <Video className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
