import { CreateBase, Form, useGetIdentity } from "ra-core";
import { Building2 } from "lucide-react";

import { SectionCard } from "../misc/SectionCard";

import { FormToolbar } from "../layout/FormToolbar";
import { RecordTenantInput } from "../tenants/RecordTenantInput";
import { useRecordTenant } from "../tenants/useRecordTenant";
import { CompanyInputs } from "./CompanyInputs";

export const CompanyCreate = () => {
  const { identity } = useGetIdentity();
  const { tenantId } = useRecordTenant("companies");
  return (
    <CreateBase
      redirect="show"
      transform={(values) => ({
        ...values,
        tenant_id: tenantId ?? values.tenant_id,
        // add https:// before website if not present
        ...(values.website &&
          !values.website.startsWith("http") && {
            website: `https://${values.website}`,
          }),
      })}
    >
      <div className="mt-2 flex lg:mr-72">
        <div className="flex-1">
          <Form defaultValues={{ sales_id: identity?.id }}>
            <SectionCard
              icon={Building2}
              title="New organization"
              description="Add a client or partner organization."
            >
              <RecordTenantInput resource="companies" />
              <CompanyInputs />
              <FormToolbar />
            </SectionCard>
          </Form>
        </div>
      </div>
    </CreateBase>
  );
};
