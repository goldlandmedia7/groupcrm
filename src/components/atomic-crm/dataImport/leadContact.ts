import type { Identifier } from "ra-core";
import { toText } from "./parseCell";
import type { ImportRow } from "./types";

/** The person behind an enquiry, from the columns of a contacts-style file. */
export type LeadContact = {
  first_name: string;
  last_name: string;
  gender?: string;
  title?: string;
  email_jsonb: { email: string; type: "Work" }[];
  phone_jsonb: { number: string; type: "Work" }[];
};

/** Undefined when the row names no person (the lead-only layout). */
export const leadContactFrom = (row: ImportRow): LeadContact | undefined => {
  const firstName = toText(row.first_name);
  const lastName = toText(row.last_name);
  if (!firstName && !lastName) return undefined;
  const email = toText(row.email_work);
  const phone = toText(row.phone_work);
  return {
    first_name: firstName ?? "",
    last_name: lastName ?? "",
    gender: toText(row.gender)?.toLowerCase(),
    title: toText(row.title),
    email_jsonb: email ? [{ email, type: "Work" }] : [],
    phone_jsonb: phone ? [{ number: phone, type: "Work" }] : [],
  };
};

/** The lead is called after its "name" column, else after the person. */
export const leadNameFrom = (
  row: ImportRow,
  contact: LeadContact | undefined,
): string | undefined =>
  toText(row.name) ??
  (contact
    ? [contact.first_name, contact.last_name].filter(Boolean).join(" ")
    : undefined);

export type LeadContactOwner = {
  company_id?: Identifier;
  tenant_id?: number;
  sales_id?: Identifier;
};
