import { CreateBase, Form, useGetIdentity } from "ra-core";
import { Building2 } from "lucide-react";

import { SectionCard } from "../misc/SectionCard";

import { CompanyInputs } from "./CompanyInputs";

export const CompanyCreate = () => {
  const { identity } = useGetIdentity();
  return (
    <CreateBase
      redirect="show"
      transform={(values) => {
        // add https:// before website if not present
        if (values.website && !values.website.startsWith("http")) {
          values.website = `https://${values.website}`;
        }
        return values;
      }}
    >
      <div className="mt-2 flex lg:mr-72">
        <div className="flex-1">
          <Form defaultValues={{ sales_id: identity?.id }}>
            <SectionCard
              icon={Building2}
              title="New organization"
              description="Add a client or partner organization."
            >
              <CompanyInputs />
            </SectionCard>
          </Form>
        </div>
      </div>
    </CreateBase>
  );
};
