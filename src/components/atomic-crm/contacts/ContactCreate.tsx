import { CreateBase, Form, useGetIdentity, type MutationMode } from "ra-core";
import { UserPlus } from "lucide-react";

import type { Contact } from "../types";
import { SectionCard } from "../misc/SectionCard";

import { ContactInputs } from "./ContactInputs";
import { RecordTenantInput } from "../tenants/RecordTenantInput";
import { useRecordTenant } from "../tenants/useRecordTenant";
import { FormToolbar } from "../layout/FormToolbar";
import {
  cleanupContactForCreate,
  defaultEmailJsonb,
  defaultPhoneJsonb,
} from "./contactModel";

export const ContactCreate = ({
  mutationMode,
}: {
  mutationMode?: MutationMode;
}) => {
  const { identity } = useGetIdentity();
  const { tenantId } = useRecordTenant("contacts");

  return (
    <CreateBase
      redirect="show"
      transform={(data: Contact) =>
        cleanupContactForCreate({
          ...data,
          tenant_id: tenantId ?? data.tenant_id,
        })
      }
      mutationMode={mutationMode}
    >
      <div className="mt-2 flex lg:mr-72">
        <div className="flex-1">
          <Form
            defaultValues={{
              sales_id: identity?.id,
              email_jsonb: defaultEmailJsonb,
              phone_jsonb: defaultPhoneJsonb,
            }}
          >
            <SectionCard
              icon={UserPlus}
              title="New contact"
              description="Add a person you work with."
            >
              <RecordTenantInput resource="contacts" />
              <ContactInputs />
              <FormToolbar />
            </SectionCard>
          </Form>
        </div>
      </div>
    </CreateBase>
  );
};
