import { useState, type FormEvent } from "react";
import { useNotify } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  LEAD_SOURCES,
  RULE_NAME_MAX,
  candidateName,
  createLeadRule,
  deleteLeadRule,
  listLeadRules,
  listRuleCandidates,
  sourceLabel,
  updateLeadRule,
  type LeadAssignmentRule,
  type RuleCandidate,
  type RuleDraft,
} from "./leadRulesApi";

const SELECT_CLASS =
  "mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm";

const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

interface LeadAssignmentRulesDialogProps {
  tenantId: number;
  companyName: string;
  onClose: () => void;
}

/**
 * Per-company rules that hand new unowned leads to people in turn. Only shown
 * to people who manage the company's leads; the database enforces the same.
 */
export function LeadAssignmentRulesDialog({
  tenantId,
  companyName,
  onClose,
}: LeadAssignmentRulesDialogProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const rulesKey = ["lead-rules", tenantId];
  const rules = useQuery({
    queryKey: rulesKey,
    queryFn: () => listLeadRules(tenantId),
  });
  const candidates = useQuery({
    queryKey: ["lead-rule-candidates", tenantId],
    queryFn: () => listRuleCandidates(tenantId),
  });
  // null: list view; "new": adding; a rule: editing it.
  const [editing, setEditing] = useState<LeadAssignmentRule | "new" | null>(
    null,
  );

  const people = candidates.data ?? [];
  const byId = new Map(people.map((person) => [person.user_id, person]));

  const run = async (action: () => Promise<void>, done: string) => {
    try {
      await action();
      notify(done, { type: "success" });
      await queryClient.invalidateQueries({ queryKey: rulesKey });
      return true;
    } catch (error) {
      notify(errorText(error, "Could not save the rule"), { type: "error" });
      return false;
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Lead assignment rules</DialogTitle>
          <DialogDescription>
            New leads in {companyName} that have no owner go to the people of
            the first matching rule, one after another. A rule for a specific
            source comes before "Any source".
          </DialogDescription>
        </DialogHeader>

        {editing ? (
          <RuleForm
            rule={editing === "new" ? null : editing}
            people={people}
            isLoadingPeople={candidates.isLoading}
            onCancel={() => setEditing(null)}
            onSave={async (draft) => {
              const saved = await run(
                () =>
                  editing === "new"
                    ? createLeadRule(tenantId, draft)
                    : updateLeadRule(editing.id, draft),
                "Rule saved",
              );
              if (saved) setEditing(null);
            }}
          />
        ) : (
          <div className="space-y-3">
            {rules.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading rules…</p>
            ) : rules.isError ? (
              <p className="text-sm text-destructive">
                {errorText(rules.error, "Could not load the rules")}
              </p>
            ) : (rules.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No rules yet. New leads stay with the person who adds them.
              </p>
            ) : (
              <ul className="space-y-2" aria-label="Assignment rules">
                {(rules.data ?? []).map((rule) => (
                  <li
                    key={rule.id}
                    className="rounded-md border p-3"
                    aria-label={rule.name}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium break-words">{rule.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {sourceLabel(rule.source)} ·{" "}
                          {rule.assignee_user_ids
                            .map((id) => candidateName(byId.get(id)))
                            .join(", ")}
                        </p>
                        {rule.is_active && (
                          <p className="text-xs text-muted-foreground">
                            Next:{" "}
                            {candidateName(
                              byId.get(
                                rule.assignee_user_ids[
                                  rule.next_index %
                                    rule.assignee_user_ids.length
                                ],
                              ),
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch
                          aria-label={`${rule.name} active`}
                          checked={rule.is_active}
                          onCheckedChange={(checked) =>
                            void run(
                              () =>
                                updateLeadRule(rule.id, { is_active: checked }),
                              checked ? "Rule turned on" : "Rule paused",
                            )
                          }
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(rule)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${rule.name}`}
                          onClick={() =>
                            void run(
                              () => deleteLeadRule(rule.id),
                              "Rule deleted",
                            )
                          }
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={() => setEditing("new")}>Add rule</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface RuleFormProps {
  rule: LeadAssignmentRule | null;
  people: RuleCandidate[];
  isLoadingPeople: boolean;
  onCancel: () => void;
  onSave: (draft: RuleDraft) => Promise<void>;
}

function RuleForm({
  rule,
  people,
  isLoadingPeople,
  onCancel,
  onSave,
}: RuleFormProps) {
  const [name, setName] = useState(rule?.name ?? "");
  const [source, setSource] = useState(rule?.source ?? "");
  const [chosen, setChosen] = useState<string[]>(rule?.assignee_user_ids ?? []);
  const [isSaving, setIsSaving] = useState(false);

  const toggle = (userId: string, checked: boolean) =>
    setChosen((current) =>
      checked
        ? [...current.filter((id) => id !== userId), userId]
        : current.filter((id) => id !== userId),
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || chosen.length === 0) return;
    setIsSaving(true);
    await onSave({
      name: name.trim(),
      source: source || null,
      assignee_user_ids: chosen,
    });
    setIsSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Rule">
      <div>
        <Label htmlFor="lead-rule-name">Rule name</Label>
        <Input
          id="lead-rule-name"
          value={name}
          maxLength={RULE_NAME_MAX}
          onChange={(event) => setName(event.target.value)}
          placeholder="Website leads"
          className="mt-1"
        />
      </div>
      <div>
        <Label htmlFor="lead-rule-source">Lead source</Label>
        <select
          id="lead-rule-source"
          className={SELECT_CLASS}
          value={source}
          onChange={(event) => setSource(event.target.value)}
        >
          <option value="">Any source</option>
          {LEAD_SOURCES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">
          People who take turns ({chosen.length} chosen)
        </legend>
        {isLoadingPeople ? (
          <p className="text-sm text-muted-foreground">Loading people…</p>
        ) : people.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nobody in this company can work leads yet.
          </p>
        ) : (
          <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
            {people.map((person) => {
              const position = chosen.indexOf(person.user_id);
              return (
                <li key={person.user_id} className="flex items-center gap-2">
                  <Checkbox
                    id={`lead-rule-${person.user_id}`}
                    checked={position >= 0}
                    onCheckedChange={(checked) =>
                      toggle(person.user_id, checked === true)
                    }
                  />
                  <label
                    htmlFor={`lead-rule-${person.user_id}`}
                    className="text-sm"
                  >
                    {candidateName(person)}
                    {person.role_label ? ` · ${person.role_label}` : ""}
                    {position >= 0 ? ` (turn ${position + 1})` : ""}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSaving || !name.trim() || chosen.length === 0}
        >
          Save rule
        </Button>
      </div>
    </form>
  );
}
