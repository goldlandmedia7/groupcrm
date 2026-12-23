import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "../misc/validation/FieldError";
import { fieldA11y, type FieldErrors } from "../misc/validation/formErrors";
import { formatAED } from "../documents/printing";
import { MAX_LINE_ITEMS, QUOTE_UNITS, lineTotal } from "./quoteSchema";
import { newLine, type LineDraft } from "./quoteFormModel";

interface LineItemsTableProps {
  formId: string;
  items: LineDraft[];
  errors: FieldErrors;
  onChange: (items: LineDraft[]) => void;
  onFieldEdited: (field: string) => void;
}

const cellClass = (errors: FieldErrors, field: string, extra = "") =>
  `w-full rounded-lg border bg-background px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${errors[field] ? "border-destructive" : "border-border"} ${extra}`;

/** Priced lines; usually one service charge for the whole scope. */
export const LineItemsTable = ({
  formId,
  items,
  errors,
  onChange,
  onFieldEdited,
}: LineItemsTableProps) => {
  const updateLine = (index: number, field: keyof LineDraft, value: string) => {
    onChange(
      items.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    );
    onFieldEdited(`lineItems.${index}.${field}`);
    onFieldEdited("lineItems");
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-foreground">Price lines</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...items, newLine()])}
          disabled={items.length >= MAX_LINE_ITEMS}
          className="flex h-7 items-center gap-1 text-xs text-primary"
        >
          <Plus className="h-3.5 w-3.5" />
          Add item
        </Button>
      </div>
      <FieldError formId={formId} field="lineItems" errors={errors} />

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-border bg-muted/50 text-[10px] uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">#</th>
              <th className="w-1/2 px-3 py-2.5 font-semibold">Description</th>
              <th className="w-24 px-2 py-2.5 font-semibold">Unit</th>
              <th className="w-20 px-2 py-2.5 font-semibold">Qty</th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Rate (AED)
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Total (AED)
              </th>
              <th className="w-10 px-2 py-2.5 text-center">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {items.map((item, idx) => (
              <tr key={item.id} className="align-top hover:bg-muted/20">
                <td className="px-3 py-2 tabular-nums text-muted-foreground">
                  {idx + 1}
                </td>
                <td className="px-3 py-2">
                  <input
                    type="text"
                    maxLength={500}
                    aria-label={`Item ${idx + 1} description`}
                    placeholder="e.g. Service charge for the above-mentioned scope"
                    value={item.description}
                    onChange={(e) =>
                      updateLine(idx, "description", e.target.value)
                    }
                    {...fieldA11y(
                      formId,
                      `lineItems.${idx}.description`,
                      errors,
                    )}
                    className={cellClass(
                      errors,
                      `lineItems.${idx}.description`,
                    )}
                  />
                  <FieldError
                    formId={formId}
                    field={`lineItems.${idx}.description`}
                    errors={errors}
                  />
                </td>
                <td className="px-2 py-2">
                  <select
                    aria-label={`Item ${idx + 1} unit`}
                    value={item.unit}
                    onChange={(e) => updateLine(idx, "unit", e.target.value)}
                    className="w-full min-w-20 rounded border border-border bg-background px-1.5 py-1 text-foreground"
                  >
                    {QUOTE_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step="any"
                    aria-label={`Item ${idx + 1} quantity`}
                    value={String(item.quantity)}
                    onChange={(e) =>
                      updateLine(idx, "quantity", e.target.value)
                    }
                    {...fieldA11y(formId, `lineItems.${idx}.quantity`, errors)}
                    className={cellClass(
                      errors,
                      `lineItems.${idx}.quantity`,
                      "tabular-nums",
                    )}
                  />
                  <FieldError
                    formId={formId}
                    field={`lineItems.${idx}.quantity`}
                    errors={errors}
                  />
                </td>
                <td className="px-3 py-2 text-right">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    aria-label={`Item ${idx + 1} rate`}
                    value={String(item.unit_price)}
                    onChange={(e) =>
                      updateLine(idx, "unit_price", e.target.value)
                    }
                    {...fieldA11y(
                      formId,
                      `lineItems.${idx}.unit_price`,
                      errors,
                    )}
                    className={cellClass(
                      errors,
                      `lineItems.${idx}.unit_price`,
                      "text-right tabular-nums",
                    )}
                  />
                  <FieldError
                    formId={formId}
                    field={`lineItems.${idx}.unit_price`}
                    errors={errors}
                  />
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums text-foreground">
                  {formatAED(lineTotal(item.quantity, item.unit_price))}
                </td>
                <td className="px-2 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => onChange(items.filter((_, i) => i !== idx))}
                    disabled={items.length <= 1}
                    aria-label={`Remove item ${idx + 1}`}
                    className="rounded p-1 text-muted-foreground hover:text-red-400 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
