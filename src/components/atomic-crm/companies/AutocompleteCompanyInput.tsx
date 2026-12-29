import { useCreate, useGetIdentity, useNotify } from "ra-core";
import { useFormContext } from "react-hook-form";
import { AutocompleteInput } from "@/components/admin/autocomplete-input";
import type { InputProps } from "ra-core";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRecordTenant } from "../tenants/useRecordTenant";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";

export const AutocompleteCompanyInput = ({
  validate,
  label,
  modal,
}: Pick<InputProps, "validate" | "label"> &
  Pick<PopoverPrimitive.Root.Props, "modal">) => {
  const [create] = useCreate();
  const { identity } = useGetIdentity();
  const notify = useNotify();
  const { getValues } = useFormContext();
  const { tenantId, needsChoice } = useRecordTenant("companies");
  const handleCreateCompany = async (name?: string) => {
    if (!name) return;
    // The new client company goes where the record being filled in goes.
    const recordTenantId = Number(getValues("tenant_id")) || tenantId;
    if (!recordTenantId && needsChoice) {
      notify("crm.record_tenant.choose_first", { type: "warning" });
      return;
    }
    try {
      const newCompany = await create(
        "companies",
        {
          data: {
            name,
            tenant_id: recordTenantId,
            sales_id: identity?.id,
            created_at: new Date().toISOString(),
          },
        },
        { returnPromise: true },
      );
      return newCompany;
    } catch {
      notify("resources.companies.autocomplete.create_error", {
        type: "error",
        messageArgs: {
          _: "An error occurred while creating the company",
        },
      });
    }
  };
  const isMobile = useIsMobile();

  return (
    <AutocompleteInput
      label={label}
      optionText="name"
      helperText={false}
      onCreate={handleCreateCompany}
      createItemLabel="resources.companies.autocomplete.create_item"
      createLabel="resources.companies.autocomplete.create_label"
      validate={validate}
      modal={modal ?? isMobile}
    />
  );
};
