import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ModalShell } from "../misc/ModalShell";
import { FieldError } from "../misc/validation/FieldError";
import { FormField, SaveError } from "../misc/validation/FormField";
import { controlClass } from "../misc/validation/formErrors";
import { useValidatedForm } from "../misc/validation/useValidatedForm";
import {
  CATEGORY_META,
  COMPANY_META,
  OPERATING_COMPANIES,
  PORTAL_CATEGORIES,
} from "./portalMeta";
import { portalSchema, toAuthorityPortal } from "./portalSchema";
import type { AuthorityPortal, OperatingCompany } from "./types";

const FORM_ID = "add-portal";

interface AddPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (portal: AuthorityPortal) => void;
  /** Company ticked when the form opens. */
  defaultCompany?: OperatingCompany;
}

export const AddPortalModal = (props: AddPortalModalProps) =>
  props.isOpen ? <PortalForm {...props} /> : null;

/** Phones get 16px text so iOS does not zoom into the field. */
const fieldClass = (errors: Record<string, string>, name: string) =>
  controlClass(errors, name, "h-10 text-base sm:h-9 sm:text-xs");

const PortalForm = ({
  onClose,
  onAdd,
  defaultCompany = "goldland",
}: AddPortalModalProps) => {
  const form = useValidatedForm(FORM_ID, portalSchema, {
    name: "",
    acronym: "",
    url: "",
    category: "municipalities",
    hotline: "",
    hours: "",
    description: "",
    companies: [defaultCompany],
  });
  const { errors, bind, values, setField } = form;
  const companies = values.companies as string[];

  const toggleCompany = (company: OperatingCompany) =>
    setField(
      "companies",
      companies.includes(company)
        ? companies.filter((item) => item !== company)
        : [...companies, company],
    );

  const save = form.handleSubmit((data) => {
    onAdd(toAuthorityPortal(data, `custom_${Date.now()}`));
    onClose();
  });

  return (
    <ModalShell
      id={FORM_ID}
      title="Add portal"
      description="Save a link your team uses. It is kept on this device only."
      onClose={onClose}
    >
      <form noValidate onSubmit={save} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormField
            form={form}
            name="name"
            label="Portal name"
            required
            className="sm:col-span-2"
          >
            <input
              {...bind("name")}
              autoFocus
              placeholder="e.g. Dubai Civil Defence"
              className={fieldClass(errors, "name")}
            />
          </FormField>
          <FormField form={form} name="acronym" label="Short name" required>
            <input
              {...bind("acronym")}
              placeholder="e.g. DCD"
              className={fieldClass(errors, "acronym")}
            />
          </FormField>
        </div>

        <FormField form={form} name="url" label="Portal link" required>
          <input
            {...bind("url")}
            type="url"
            inputMode="url"
            placeholder="https://"
            className={fieldClass(errors, "url")}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormField form={form} name="category" label="Category">
            <select
              {...bind("category")}
              className={fieldClass(errors, "category")}
            >
              {PORTAL_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_META[category].label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField form={form} name="hotline" label="Hotline">
            <input
              {...bind("hotline")}
              type="tel"
              placeholder="e.g. 800 900"
              className={fieldClass(errors, "hotline")}
            />
          </FormField>
          <FormField form={form} name="hours" label="Working hours">
            <input
              {...bind("hours")}
              placeholder="e.g. 07:30 – 15:30"
              className={fieldClass(errors, "hours")}
            />
          </FormField>
        </div>

        <FormField form={form} name="description" label="Services">
          <textarea
            {...bind("description")}
            rows={2}
            placeholder="What the team uses this portal for"
            className={controlClass(
              errors,
              "description",
              "text-base sm:text-xs",
            )}
          />
        </FormField>

        <fieldset className="space-y-1">
          <legend className="font-semibold text-muted-foreground">
            Companies <span className="text-destructive">*</span>
          </legend>
          <div
            id={`${FORM_ID}-companies`}
            tabIndex={-1}
            className="flex flex-wrap gap-2"
          >
            {OPERATING_COMPANIES.map((company) => {
              const isSelected = companies.includes(company);
              return (
                <button
                  key={company}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleCompany(company)}
                  className={cn(
                    "h-10 rounded-full border px-3 text-xs font-medium transition-colors sm:h-8",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {COMPANY_META[company].label}
                </button>
              );
            })}
          </div>
          <FieldError formId={FORM_ID} field="companies" errors={errors} />
        </fieldset>

        <SaveError message={form.saveError} />

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="h-10 sm:h-9"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" className="h-10 sm:h-9">
            Save portal
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};
