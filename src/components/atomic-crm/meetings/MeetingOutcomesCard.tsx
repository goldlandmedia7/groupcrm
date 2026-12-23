import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCanAccess, useNotify } from "ra-core";
import { ClipboardList, ListPlus, Send, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatDue } from "../work/taskGroups";
import { listAssignablePeople, listPeopleNames } from "../work/workApi";
import { STATUS_LABELS, STATUS_STYLES, personName } from "../work/workTypes";
import { CreateTaskFromOutcomeDialog } from "./CreateTaskFromOutcomeDialog";
import {
  OUTCOME_KINDS,
  OUTCOME_KIND_LABELS,
  OUTCOME_TEXT_MAX,
  addOutcome,
  deleteOutcome,
  listOutcomes,
  type MeetingOutcome,
  type OutcomeKind,
} from "./outcomesApi";
import { LinesSkeleton } from "../misc/Skeletons";

const KIND_STYLES: Record<OutcomeKind, string> = {
  action: "border-primary/40 text-primary",
  decision: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  note: "text-muted-foreground",
};

interface MeetingOutcomesCardProps {
  meetingId: number | string;
  tenantId: number;
  /** The host, or someone who may edit meetings in this company. */
  canEdit: boolean;
}

/** Notes, decisions and action items of a meeting; actions become tasks. */
export function MeetingOutcomesCard({
  meetingId,
  tenantId,
  canEdit,
}: MeetingOutcomesCardProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<OutcomeKind>("action");
  const [text, setText] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [taskFor, setTaskFor] = useState<MeetingOutcome | null>(null);
  const { canAccess: canCreateTasks = false } = useCanAccess({
    resource: "tasks",
    action: "create",
  });
  const queryKey = ["meeting-outcomes", String(meetingId)];
  const outcomes = useQuery({
    queryKey,
    queryFn: () => listOutcomes(meetingId),
    meta: { persist: false },
  });
  const canMakeTasks = canEdit && canCreateTasks;
  const people = useQuery({
    queryKey: ["meeting-outcomes", "people", tenantId],
    queryFn: () => listAssignablePeople(tenantId),
    enabled: canMakeTasks,
    staleTime: 60_000,
    meta: { persist: false },
  });
  const names = useQuery({
    queryKey: ["meeting-outcomes", "names"],
    queryFn: listPeopleNames,
    staleTime: 5 * 60_000,
    meta: { persist: false },
  });
  const peopleById = new Map(
    (names.data ?? []).map((person) => [person.user_id, person]),
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const run = async (change: () => Promise<void>, failure: string) => {
    setIsBusy(true);
    try {
      await change();
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : failure, {
        type: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    void run(async () => {
      await addOutcome(meetingId, kind, clean);
      setText("");
    }, "Could not save the outcome");
  };

  const items = outcomes.data ?? [];
  const openActions = items.filter(
    (item) => item.kind === "action" && !item.task_id,
  ).length;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ClipboardList className="size-4 text-primary" />
          Meeting outcomes
          {items.length > 0 && (
            <Badge variant="outline" className="text-[10px]">
              {items.length}
            </Badge>
          )}
        </CardTitle>
        <CardDescription className="text-xs">
          Record what was decided and who does what next. Action items can
          become tasks.
          {openActions > 0 &&
            ` ${openActions} action ${openActions === 1 ? "item has" : "items have"} no task yet.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {outcomes.isLoading ? (
          <LinesSkeleton label="Loading outcomes" />
        ) : outcomes.error ? (
          <p className="text-sm text-destructive">
            {outcomes.error instanceof Error
              ? outcomes.error.message
              : "Could not load the meeting outcomes."}
          </p>
        ) : items.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">
            No outcomes recorded yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="space-y-1.5 rounded-md border bg-muted/30 p-3"
              >
                <div className="flex items-start gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0 text-[10px]",
                      KIND_STYLES[item.kind],
                    )}
                  >
                    {OUTCOME_KIND_LABELS[item.kind]}
                  </Badge>
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
                    {item.decision}
                  </p>
                  {canEdit && !item.task_id && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={`Remove ${item.decision}`}
                      disabled={isBusy}
                      onClick={() =>
                        void run(
                          () => deleteOutcome(item.id),
                          "Could not remove the outcome",
                        )
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
                {item.kind === "action" &&
                  (item.task ? (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Task for{" "}
                        {peopleById.has(item.task.assignee_user_id ?? "")
                          ? personName(
                              peopleById.get(item.task.assignee_user_id ?? ""),
                            )
                          : "a colleague"}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-medium",
                          STATUS_STYLES[item.task.status],
                        )}
                      >
                        {STATUS_LABELS[item.task.status]}
                      </span>
                      {item.task.due_date && (
                        <span>{formatDue(item.task.due_date)}</span>
                      )}
                    </p>
                  ) : item.task_id ? (
                    <p className="text-xs text-muted-foreground">
                      A task was created for this item.
                    </p>
                  ) : canMakeTasks ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5 sm:h-8"
                      onClick={() => setTaskFor(item)}
                    >
                      <ListPlus className="size-4" /> Create task
                    </Button>
                  ) : null)}
              </li>
            ))}
          </ul>
        )}

        {canEdit && (
          <form onSubmit={submit} className="space-y-2 border-t pt-3">
            <div
              className="flex flex-wrap gap-1"
              role="radiogroup"
              aria-label="Outcome type"
            >
              {OUTCOME_KINDS.map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  role="radio"
                  aria-checked={kind === option}
                  variant={kind === option ? "default" : "outline"}
                  className="h-9 sm:h-8"
                  onClick={() => setKind(option)}
                >
                  {OUTCOME_KIND_LABELS[option]}
                </Button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <Textarea
                aria-label="New outcome"
                rows={2}
                maxLength={OUTCOME_TEXT_MAX}
                placeholder={
                  kind === "action"
                    ? "e.g. Send the revised drawings to the client"
                    : kind === "decision"
                      ? "e.g. Handover moves to Thursday"
                      : "Anything worth remembering"
                }
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <Button
                type="submit"
                size="icon"
                className="size-10 shrink-0"
                aria-label="Save outcome"
                disabled={isBusy || !text.trim()}
              >
                <Send className="size-4" />
              </Button>
            </div>
          </form>
        )}
      </CardContent>

      {taskFor && (
        <CreateTaskFromOutcomeDialog
          outcome={taskFor}
          people={people.data ?? []}
          isLoadingPeople={people.isLoading}
          onClose={() => setTaskFor(null)}
          onCreated={() => {
            setTaskFor(null);
            void refresh();
          }}
        />
      )}
    </Card>
  );
}
