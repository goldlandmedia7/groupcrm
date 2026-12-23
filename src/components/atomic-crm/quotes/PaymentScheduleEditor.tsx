import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "../misc/validation/FieldError";
import { fieldA11y, type FieldErrors } from "../misc/validation/formErrors";
import { formatAED } from "../documents/printing";
import { scheduleProblem, summarizeSchedule } from "./paymentSchedule";
import { MAX_MILESTONES } from "./quoteSchema";
import { newMilestone, type MilestoneDraft } from "./quoteFormModel";

interface PaymentScheduleEditorProps {
  formId: string;
  milestones: MilestoneDraft[];
  total: number;
  errors: FieldErrors;
  onChange: (milestones: MilestoneDraft[]) => void;
}

const inputClass = (hasError: boolean, extra = "") =>
  `w-full rounded-lg border bg-background px-2 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${hasError ? "border-destructive" : "border-border"} ${extra}`;

const asInputs = (milestones: MilestoneDraft[]) =>
  milestones.map((m) => ({
    type: m.type,
    percentage: m.type === "percentage" ? m.value : 0,
    fixed_amount: m.type === "fixed" ? m.value : 0,
  }));

/**
 * Payment milestones: a percentage or a fixed amount each, with an optional
 * condition and due date. Fixed amounts come first; percentages share the rest.
 */
export const PaymentScheduleEditor = ({
  formId,
  milestones,
  total,
  errors,
  onChange,
}: PaymentScheduleEditorProps) => {
  const summary = summarizeSchedule(asInputs(milestones), total);
  const problem = scheduleProblem(asInputs(milestones), total);
  const update = (index: number, patch: Partial<MilestoneDraft>) =>
    onChange(milestones.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= milestones.length) return;
    const next = [...milestones];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-foreground">
          Payment schedule
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...milestones, newMilestone()])}
          disabled={milestones.length >= MAX_MILESTONES}
          className="h-7 gap-1 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          Add milestone
        </Button>
      </div>
      {milestones.length === 0 && (
        <p className="text-muted-foreground">
          No schedule: the client pays the full amount.
        </p>
      )}
      <ol className="space-y-2">
        {milestones.map((m, index) => {
          const prefix = `milestones.${index}`;
          return (
            <li
              key={m.id}
              className="grid grid-cols-[auto_1fr] gap-2 rounded-lg border border-border/70 p-2 sm:grid-cols-[auto_9rem_7rem_1fr_9rem_auto]"
            >
              <span className="pt-2 tabular-nums text-muted-foreground">
                {index + 1}.
              </span>
              <select
                aria-label={`Milestone ${index + 1} type`}
                value={m.type}
                onChange={(e) =>
                  update(index, {
                    type: e.target.value as MilestoneDraft["type"],
                  })
                }
                className={inputClass(false)}
              >
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed amount</option>
              </select>
              <div className="col-start-2 sm:col-start-auto">
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={m.type === "fixed" ? "0.01" : "any"}
                    aria-label={`Milestone ${index + 1} ${m.type === "fixed" ? "amount (AED)" : "percentage"}`}
                    value={String(m.value)}
                    onChange={(e) => update(index, { value: e.target.value })}
                    {...fieldA11y(formId, `${prefix}.value`, errors)}
                    className={inputClass(
                      Boolean(errors[`${prefix}.value`]),
                      "pr-8 text-right tabular-nums",
                    )}
                  />
                  <span className="pointer-events-none absolute right-2 top-1.5 text-muted-foreground">
                    {m.type === "fixed" ? "AED" : "%"}
                  </span>
                </div>
                <FieldError
                  formId={formId}
                  field={`${prefix}.value`}
                  errors={errors}
                />
              </div>
              <div className="col-start-2 sm:col-start-auto">
                <input
                  type="text"
                  maxLength={500}
                  aria-label={`Milestone ${index + 1} condition`}
                  placeholder="e.g. Advance upon order"
                  value={m.description}
                  onChange={(e) =>
                    update(index, { description: e.target.value })
                  }
                  {...fieldA11y(formId, `${prefix}.description`, errors)}
                  className={inputClass(
                    Boolean(errors[`${prefix}.description`]),
                  )}
                />
                <FieldError
                  formId={formId}
                  field={`${prefix}.description`}
                  errors={errors}
                />
                <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {formatAED(summary.amounts[index] ?? 0)}
                </p>
              </div>
              <div className="col-start-2 sm:col-start-auto">
                <input
                  type="date"
                  aria-label={`Milestone ${index + 1} due date`}
                  value={m.dueDate}
                  onChange={(e) => update(index, { dueDate: e.target.value })}
                  {...fieldA11y(formId, `${prefix}.dueDate`, errors)}
                  className={inputClass(Boolean(errors[`${prefix}.dueDate`]))}
                />
                <FieldError
                  formId={formId}
                  field={`${prefix}.dueDate`}
                  errors={errors}
                />
              </div>
              <div className="col-start-2 flex gap-0.5 sm:col-start-auto">
                <button
                  type="button"
                  aria-label={`Move milestone ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move milestone ${index + 1} down`}
                  disabled={index === milestones.length - 1}
                  onClick={() => move(index, 1)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove milestone ${index + 1}`}
                  onClick={() =>
                    onChange(milestones.filter((_, i) => i !== index))
                  }
                  className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {milestones.length > 0 && (
        <p
          className={`text-[11px] ${problem ? "text-destructive" : "text-muted-foreground"}`}
          aria-live="polite"
        >
          {summary.percentCount > 0 &&
            `Percentages: ${summary.percentTotal}% of ${formatAED(summary.remainder)}. `}
          {summary.fixedTotal > 0 &&
            `Fixed: ${formatAED(summary.fixedTotal)}. `}
          {problem ?? "Schedule adds up."}
        </p>
      )}
      <FieldError formId={formId} field="milestones" errors={errors} />
    </div>
  );
};
