import { email, required, useGetIdentity, useRecordContext } from "ra-core";
import { BooleanInput } from "@/components/admin/boolean-input";
import { SelectInput } from "@/components/admin/select-input";
import { TextInput } from "@/components/admin/text-input";

import type { Sale } from "../types";
import { SALES_ROLE_CHOICES } from "./salesInviteSchema";

export function SalesInputs() {
  const { identity } = useGetIdentity();
  const record = useRecordContext<Sale>();
  return (
    <div className="space-y-4 w-full">
      <TextInput source="first_name" validate={required()} helperText={false} />
      <TextInput source="last_name" validate={required()} helperText={false} />
      <TextInput
        source="email"
        validate={[required(), email()]}
        helperText={false}
      />
      <SelectInput
        source="role_key"
        label="Role"
        choices={[...SALES_ROLE_CHOICES]}
        validate={required()}
        helperText={false}
      />
      <SelectInput
        source="tenant_id"
        label="Operating company"
        choices={[
          { id: 1, name: "Goldland Contracting LLC" },
          { id: 2, name: "Abbadi Tech Technical Services LLC" },
          { id: 3, name: "Casavera Interiors LLC" },
        ]}
        validate={required()}
        helperText={false}
      />
      <BooleanInput
        source="administrator"
        readOnly={record?.id === identity?.id}
        helperText={false}
      />
      <BooleanInput
        source="disabled"
        readOnly={record?.id === identity?.id}
        helperText={false}
      />
    </div>
  );
}
