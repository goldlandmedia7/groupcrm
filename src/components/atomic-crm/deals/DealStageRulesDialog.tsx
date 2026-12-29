import { useState } from "react";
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
import { Switch } from "@/components/ui/switch";
import { useConfigurationContext } from "../root/ConfigurationContext";
import {
  STAGE_REQUIREMENTS,
  deleteStageRule,
  listStageRules,
  requirementLabel,
  saveStageRule,
  type DealStageRule,
  type StageRequirement,
} from "./stageRulesApi";

const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

interface DealStageRulesDialogProps {
  tenantId: number;
  companyName: string;
  onClose: () => void;
}

/**
 * Per-company rules: what a deal must have before it can enter a stage.
 * The database enforces them on every change; this screen only edits them.
 */
export function DealStageRulesDialog({
  tenantId,
  companyName,
  onClose,
}: DealStageRulesDialogProps) {
  const { dealStages } = useConfigurationContext();
  const queryKey = ["deal-stage-rules", tenantId];
  const rules = useQuery({
    queryKey,
    queryFn: () => listStageRules(tenantId),
  });
  const [editingStage, setEditingStage] = useState<string | null>(null);
  const ruleFor = (stage: string) =>
    (rules.data ?? []).find((rule) => rule.to_stage === stage);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Deal stage rules</DialogTitle>
          <DialogDescription>
            In {companyName}, a deal can only enter a stage once the details it
            requires are filled in. Deals already in a stage are not affected.
          </DialogDescription>
        </DialogHeader>
        {rules.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading rules…</p>
        ) : rules.isError ? (
          <p className="text-sm text-destructive">
            {errorText(rules.error, "Could not load the rules")}
          </p>
        ) : (
          <ul className="space-y-2" aria-label="Stages">
            {dealStages.map((stage) => {
              const rule = ruleFor(stage.value);
              return (
                <li
                  key={stage.value}
                  aria-label={stage.label}
                  className="rounded-md border p-3"
                >
                  {editingStage === stage.value ? (
                    <StageRuleForm
                      tenantId={tenantId}
                      stage={stage.value}
                      stageLabel={stage.label}
                      rule={rule}
                      queryKey={queryKey}
                      onDone={() => setEditingStage(null)}
                    />
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{stage.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {rule
                            ? `${rule.is_active ? "Requires" : "Paused"}: ${rule.required_fields
                                .map(requirementLabel)
                                .join(", ")}`
                            : "No requirements"}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${stage.label}`}
                        onClick={() => setEditingStage(stage.value)}
                      >
                        {rule ? "Edit" : "Add rule"}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface StageRuleFormProps {
  tenantId: number;
  stage: string;
  stageLabel: string;
  rule: DealStageRule | undefined;
  queryKey: (string | number)[];
  onDone: () => void;
}

function StageRuleForm({
  tenantId,
  stage,
  stageLabel,
  rule,
  queryKey,
  onDone,
}: StageRuleFormProps) {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [required, setRequired] = useState<StageRequirement[]>(
    rule?.required_fields ?? [],
  );
  const [isActive, setIsActive] = useState(rule?.is_active ?? true);
  const [isSaving, setIsSaving] = useState(false);

  const run = async (action: () => Promise<void>, done: string) => {
    setIsSaving(true);
    try {
      await action();
      notify(done, { type: "success" });
      await queryClient.invalidateQueries({ queryKey });
      onDone();
    } catch (error) {
      notify(errorText(error, "Could not save the stage rule"), {
        type: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const toggle = (value: StageRequirement, checked: boolean) =>
    setRequired((current) =>
      checked
        ? [...current.filter((item) => item !== value), value]
        : current.filter((item) => item !== value),
    );

  return (
    <div className="space-y-3">
      <p className="font-medium">To enter {stageLabel}, a deal needs:</p>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {STAGE_REQUIREMENTS.map((item) => (
          <li key={item.value} className="flex items-center gap-2">
            <Checkbox
              id={`stage-${stage}-${item.value}`}
              checked={required.includes(item.value)}
              onCheckedChange={(checked) =>
                toggle(item.value, checked === true)
              }
            />
            <label htmlFor={`stage-${stage}-${item.value}`} className="text-sm">
              {item.label}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Switch
          id={`stage-${stage}-active`}
          aria-label={`${stageLabel} rule active`}
          checked={isActive}
          onCheckedChange={(checked) => setIsActive(checked)}
        />
        <label htmlFor={`stage-${stage}-active`} className="text-sm">
          Rule active
        </label>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {rule && (
          <Button
            type="button"
            variant="ghost"
            disabled={isSaving}
            onClick={() =>
              void run(() => deleteStageRule(rule.id), "Stage rule removed")
            }
          >
            Remove rule
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={isSaving || required.length === 0}
          onClick={() =>
            void run(
              () => saveStageRule(tenantId, rule, stage, required, isActive),
              "Stage rule saved",
            )
          }
        >
          Save
        </Button>
      </div>
    </div>
  );
}
