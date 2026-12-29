import { useGetIdentity, useTranslate } from "ra-core";
import { CreateSheet, type CreateSheetProps } from "../misc/CreateSheet";
import { RecordTenantInput } from "../tenants/RecordTenantInput";
import { useRecordTenant } from "../tenants/useRecordTenant";
import type { Contact } from "../types";
import { ContactInputs } from "./ContactInputs";
import {
  cleanupContactForCreate,
  defaultEmailJsonb,
  defaultPhoneJsonb,
} from "./contactModel";

export interface ContactCreateSheetProps extends Pick<
  CreateSheetProps,
  "mutationOptions" | "redirect"
> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Operating company already chosen in the form this sheet opened from. */
  presetTenantId?: number;
  defaultValues?: CreateSheetProps["defaultValues"];
}

export const ContactCreateSheet = ({
  open,
  onOpenChange,
  presetTenantId,
  defaultValues,
  mutationOptions,
  redirect,
}: ContactCreateSheetProps) => {
  const { identity } = useGetIdentity();
  const { tenantId } = useRecordTenant("contacts");
  const translate = useTranslate();
  return (
    <CreateSheet
      resource="contacts"
      title={translate("resources.contacts.action.new")}
      defaultValues={{
        sales_id: identity?.id,
        email_jsonb: defaultEmailJsonb,
        phone_jsonb: defaultPhoneJsonb,
        ...defaultValues,
        // Read by the "create client company" option inside this form.
        ...(presetTenantId && { tenant_id: presetTenantId }),
      }}
      transform={(data: Contact) =>
        cleanupContactForCreate({
          ...data,
          tenant_id: presetTenantId ?? tenantId ?? data.tenant_id,
        })
      }
      open={open}
      onOpenChange={onOpenChange}
      mutationOptions={mutationOptions}
      redirect={redirect}
    >
      {!presetTenantId && <RecordTenantInput resource="contacts" />}
      <ContactInputs />
    </CreateSheet>
  );
};
