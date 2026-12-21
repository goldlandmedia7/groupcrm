import { required, useTranslate } from "ra-core";
import { AutocompleteArrayInput } from "@/components/admin/autocomplete-array-input";
import { AutocompleteInput } from "@/components/admin/autocomplete-input";
import { ReferenceArrayInput } from "@/components/admin/reference-array-input";
import { ReferenceInput } from "@/components/admin/reference-input";
import { TextInput } from "@/components/admin/text-input";
import { NumberInput } from "@/components/admin/number-input";
import { DateInput } from "@/components/admin/date-input";
import { SelectInput } from "@/components/admin/select-input";
import { Separator } from "@/components/ui/separator";
import { useIsMobile } from "@/hooks/use-mobile";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { AutocompleteCompanyInput } from "../companies/AutocompleteCompanyInput.tsx";
import { AutocompleteContactInput } from "../contacts/AutocompleteContactInput.tsx";
import { NON_NEGATIVE_AMOUNT } from "../misc/validation/raValidators";
import type { Sale } from "../types";

const saleOptionRenderer = (choice: Sale) =>
  `${choice.first_name} ${choice.last_name}`;

export const DealInputs = () => {
  const isMobile = useIsMobile();
  return (
    <div className="flex flex-col gap-10 p-1">
      <DealInfoInputs />

      <div className={`flex gap-6 ${isMobile ? "flex-col" : "flex-row"}`}>
        <DealLinkedToInputs />
        <Separator orientation={isMobile ? "horizontal" : "vertical"} />
        <DealMiscInputs />
      </div>
    </div>
  );
};

const DealInfoInputs = () => {
  return (
    <div className="flex flex-col gap-4 flex-1">
      <TextInput source="name" validate={required()} helperText={false} />
      <TextInput source="description" multiline rows={3} helperText={false} />
    </div>
  );
};

const DealLinkedToInputs = () => {
  const translate = useTranslate();
  return (
    <div className="flex flex-col gap-4 flex-1">
      <h6 className="text-lg font-semibold">
        {translate("resources.deals.inputs.linked_to")}
      </h6>
      <ReferenceInput source="company_id" reference="companies">
        <AutocompleteCompanyInput
          label="resources.deals.fields.company_id"
          validate={required()}
          modal
        />
      </ReferenceInput>

      <ReferenceArrayInput source="contact_ids" reference="contacts_summary">
        <AutocompleteContactInput label="resources.deals.fields.contact_ids" />
      </ReferenceArrayInput>
    </div>
  );
};

const DealMiscInputs = () => {
  const { dealStages, dealCategories } = useConfigurationContext();
  const translate = useTranslate();
  return (
    <div className="flex flex-col gap-4 flex-1">
      <h6 className="text-lg font-semibold">
        {translate("resources.deals.field_categories.misc")}
      </h6>

      <AutocompleteArrayInput
        source="categories"
        choices={dealCategories}
        optionText="label"
        optionValue="value"
        helperText={false}
      />
      <NumberInput
        source="amount"
        defaultValue={0}
        min={0}
        helperText={false}
        validate={NON_NEGATIVE_AMOUNT}
      />
      <DateInput
        validate={required()}
        source="expected_closing_date"
        helperText={false}
        defaultValue={new Date().toISOString().split("T")[0]}
      />
      <SelectInput
        source="stage"
        choices={dealStages}
        optionText="label"
        optionValue="value"
        defaultValue="NEW"
        helperText={false}
        validate={required()}
      />
      {/* Lead-specific fields */}
      <div className="mt-4">
        <SelectInput
          source="high_risk"
          choices={[
            { value: true, label: "High Risk" },
            { value: false, label: "Normal" },
          ]}
          optionText="label"
          optionValue="value"
          helperText={false}
        />
        <DateInput
          source="next_follow_up"
          defaultValue={
            new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
              .toISOString()
              .split("T")[0]
          }
          helperText={false}
        />
        <TextInput
          source="reason"
          helperText={false}
          placeholder={translate("crm.deal.reason_placeholder", {
            _: "Enter reason (required for COLD/JUNK/LOST)",
          })}
        />
        {/* The account manager is a person (sales), not a company: a company
            picker here showed blank names and offered to create a company. */}
        <ReferenceInput
          source="owner_id"
          reference="sales"
          filter={{ "disabled@neq": true }}
          sort={{ field: "last_name", order: "ASC" }}
        >
          <AutocompleteInput
            label="resources.deals.fields.owner_id"
            optionText={saleOptionRenderer}
            helperText={false}
            modal
            validate={required()}
          />
        </ReferenceInput>
        <TextInput
          source="lead_source"
          helperText={false}
          placeholder={translate("crm.deal.lead_source_placeholder", {
            _: "e.g. website, meta, cold call",
          })}
        />
        <DateInput source="contacted_at" helperText={false} />
      </div>
    </div>
  );
};
