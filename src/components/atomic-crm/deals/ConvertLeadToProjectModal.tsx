import { useNotify, useRedirect } from "ra-core";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Building2, Banknote } from "lucide-react";
import { broadcastCrmMutation } from "@/hooks/useRealtimeSync";
import type { Deal } from "../types";
import { FieldError } from "../misc/validation/FieldError";
import { SaveError } from "../misc/validation/FormField";
import { fieldA11y } from "../misc/validation/formErrors";
import { addDaysInput, todayInput } from "../misc/validation/fields";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import { useTenantMembers } from "../misc/useTenantMembers";
import { convertLeadSchema } from "./convertLeadSchema";
import { convertLeadToProject } from "./convertLeadApi";
import { PROJECT_STAGES } from "../projects/projectStages";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from "../invoices/invoiceSchemas";

interface ConvertLeadToProjectModalProps {
  deal: Deal | null;
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const FORM_ID = "convert-lead";

export const ConvertLeadToProjectModal = (
  props: ConvertLeadToProjectModalProps,
) => (props.deal ? <ConvertLeadForm {...props} deal={props.deal} /> : null);

const ConvertLeadForm = ({
  deal,
  open,
  onClose,
  onSuccess,
}: ConvertLeadToProjectModalProps & { deal: Deal }) => {
  const notify = useNotify();
  const redirect = useRedirect();

  const tenantId = deal.tenant_id || 1;
  const { members: engineers } = useTenantMembers(tenantId, {
    enabled: open,
  });

  const form = useValidatedForm(
    FORM_ID,
    convertLeadSchema(),
    {
      contractValue: String(deal.amount ?? 0),
      targetDate: addDaysInput(90),
      engineerId: "",
      siteLocation: "",
      scope: deal.description ?? "",
      advanceAmount: "",
      advancePaidOn: todayInput(),
      advanceMethod: "bank_transfer",
      advanceReference: "",
    },
    "Could not convert the lead to a project.",
  );
  const { errors, bind } = form;

  const handleConvert = form.handleSubmit(async (data) => {
    // The project starts at "New Project"; the reference number
    // (GL-PRJ-2026-001 ...) is assigned by the database.
    const milestones = PROJECT_STAGES.map((stage, index) => ({
      id: `m-${index + 1}`,
      title: stage.label,
      completed: false,
      due_date: data.targetDate,
    }));
    const project = await convertLeadToProject(deal, data, milestones);

    broadcastCrmMutation("projects");
    broadcastCrmMutation("deals");
    notify(
      project.reference_no
        ? `Lead converted to project ${project.reference_no}`
        : "Lead converted to a project",
      { type: "success" },
    );
    onClose();
    onSuccess?.();
    redirect(`/projects/${project.id}/show`);
  });

  return (
    <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-5 w-5 text-amber-500" />
            Convert lead to project
          </DialogTitle>
          <DialogDescription className="text-xs">
            A lead becomes a project once the client has paid the advance.
            Record the advance, then set up the project.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Lead Summary Info */}
          <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
            <span className="font-semibold text-foreground text-sm block truncate">
              {deal.name}
            </span>
            <div className="flex items-center gap-2 text-muted-foreground">
              <span className="font-bold text-primary">
                {tenantId === 1
                  ? "Goldland Approvals"
                  : tenantId === 2
                    ? "Abbadi MEP Services"
                    : "Casavera Fit-out"}
              </span>
              <span>•</span>
              <span>AED {Number(deal.amount || 0).toLocaleString()}</span>
            </div>
          </div>

          <form
            id={FORM_ID}
            noValidate
            onSubmit={handleConvert}
            className="space-y-3"
          >
            <fieldset className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
              <legend className="flex items-center gap-1.5 px-1 text-[11px] font-semibold">
                <Banknote className="h-3.5 w-3.5 text-amber-600" />
                Advance payment received *
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label
                    htmlFor={`${FORM_ID}-advanceAmount`}
                    className="text-[11px] font-semibold"
                  >
                    Advance amount (AED) *
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    {...bind("advanceAmount")}
                    className="h-8 text-xs font-semibold"
                  />
                  <FieldError
                    formId={FORM_ID}
                    field="advanceAmount"
                    errors={errors}
                  />
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor={`${FORM_ID}-advancePaidOn`}
                    className="text-[11px] font-semibold"
                  >
                    Paid on *
                  </Label>
                  <Input
                    type="date"
                    max={todayInput()}
                    {...bind("advancePaidOn")}
                    className="h-8 text-xs"
                  />
                  <FieldError
                    formId={FORM_ID}
                    field="advancePaidOn"
                    errors={errors}
                  />
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor={`${FORM_ID}-advanceMethod`}
                    className="text-[11px] font-semibold"
                  >
                    Paid by *
                  </Label>
                  <select
                    {...bind("advanceMethod")}
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor={`${FORM_ID}-advanceReference`}
                    className="text-[11px] font-semibold"
                  >
                    Reference
                  </Label>
                  <Input
                    maxLength={80}
                    {...bind("advanceReference")}
                    placeholder="Transfer / cheque / receipt no."
                    className="h-8 text-xs"
                  />
                  <FieldError
                    formId={FORM_ID}
                    field="advanceReference"
                    errors={errors}
                  />
                </div>
              </div>
            </fieldset>
            <p className="text-[11px] text-muted-foreground">
              The lead moves to Won and the project reference number is assigned
              when you confirm.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label
                  htmlFor={`${FORM_ID}-contractValue`}
                  className="text-[11px] font-semibold"
                >
                  Contract value (AED)
                </Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  {...bind("contractValue")}
                  className="h-8 text-xs font-semibold"
                />
                <FieldError
                  formId={FORM_ID}
                  field="contractValue"
                  errors={errors}
                />
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor={`${FORM_ID}-targetDate`}
                  className="text-[11px] font-semibold"
                >
                  Target completion *
                </Label>
                <Input
                  type="date"
                  min={todayInput()}
                  {...bind("targetDate")}
                  className="h-8 text-xs"
                />
                <FieldError
                  formId={FORM_ID}
                  field="targetDate"
                  errors={errors}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label
                htmlFor={`${FORM_ID}-engineerId`}
                className="text-[11px] font-semibold"
              >
                Site engineer lead
              </Label>
              <select
                {...bind("engineerId")}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Assign later</option>
                {engineers.map((sale) => (
                  <option key={sale.id} value={String(sale.id)}>
                    {sale.first_name} {sale.last_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label
                htmlFor={`${FORM_ID}-siteLocation`}
                className="text-[11px] font-semibold"
              >
                Site location *
              </Label>
              <Input
                maxLength={200}
                {...bind("siteLocation")}
                placeholder="e.g. Downtown Dubai / Dubai Hills / JAFZA"
                className="h-8 text-xs"
              />
              <FieldError
                formId={FORM_ID}
                field="siteLocation"
                errors={errors}
              />
            </div>

            <div className="space-y-1">
              <Label
                htmlFor={`${FORM_ID}-scope`}
                className="text-[11px] font-semibold"
              >
                Scope of work
              </Label>
              <Textarea
                rows={2}
                maxLength={4000}
                {...bind("scope")}
                {...fieldA11y(FORM_ID, "scope", errors)}
                className="text-xs resize-none"
              />
              <FieldError formId={FORM_ID} field="scope" errors={errors} />
            </div>
            <SaveError message={form.saveError} />
          </form>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={form.saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            type="submit"
            form={FORM_ID}
            disabled={form.saving}
            className="gap-1.5"
          >
            <CheckCircle2 className="h-4 w-4" />
            {form.saving ? "Converting…" : "Convert to project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ConvertLeadToProjectModal;
