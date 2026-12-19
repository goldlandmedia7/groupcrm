import { useRecordContext } from "ra-core";
import { useWatch } from "react-hook-form";
import { useTenantContext } from "@/hooks/useTenant";
import { DuplicateWarning } from "../duplicates/DuplicateWarning";
import { emailToCheck, phoneToCheck } from "../duplicates/duplicateApi";
import { useDuplicateCheck } from "../duplicates/useDuplicateCheck";

interface PhoneEntry {
  number?: string | null;
}
interface EmailEntry {
  email?: string | null;
}

/**
 * Warns, inside the contact form, when the first complete phone or email is
 * already on a lead or contact of this company. The contact being edited is
 * not reported as its own duplicate.
 */
export const ContactDuplicateWarning = () => {
  const record = useRecordContext<{
    id?: number | string;
    tenant_id?: number | null;
  }>();
  const { tenant } = useTenantContext();
  const phones = (useWatch({ name: "phone_jsonb" }) ?? []) as PhoneEntry[];
  const emails = (useWatch({ name: "email_jsonb" }) ?? []) as EmailEntry[];

  const phone = phones
    .map((entry) => phoneToCheck(entry?.number))
    .find(Boolean);
  const email = emails.map((entry) => emailToCheck(entry?.email)).find(Boolean);
  const recordId = record?.id != null ? Number(record.id) : null;

  const { matches } = useDuplicateCheck({
    tenantId: record?.tenant_id ?? tenant?.tenant_id ?? null,
    phone,
    email,
    excludeType: recordId != null ? "contact" : undefined,
    excludeId: recordId,
  });

  return <DuplicateWarning matches={matches} />;
};
