import { required } from "ra-core";
import { SelectInput } from "@/components/admin/select-input";
import type { TenantOwnedResource } from "../providers/types";
import { useRecordTenant } from "./useRecordTenant";

/** Asks for the operating company of a new record, only when it is not known. */
export const RecordTenantInput = ({
  resource,
}: {
  resource: TenantOwnedResource;
}) => {
  const { choices, needsChoice } = useRecordTenant(resource);
  if (!needsChoice) return null;
  return (
    <SelectInput
      source="tenant_id"
      label="crm.record_tenant.label"
      choices={choices}
      translateChoice={false}
      validate={required()}
      helperText={false}
    />
  );
};
