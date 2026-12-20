import { useState } from "react";
import { useGetIdentity, useNotify, useTranslate } from "ra-core";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { useTenantContext } from "@/hooks/useTenant";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { DuplicateWarning } from "../duplicates/DuplicateWarning";
import { useDuplicateCheck } from "../duplicates/useDuplicateCheck";
import { useQuery } from "@tanstack/react-query";
import { ruleForNewLead } from "./leadRulesApi";

const supabase = getSupabaseClient();

interface LeadFormData {
  id?: string;
  source: string;
  service: string;
  project_type: string;
  location: string;
  priority: string;
  estimated_value: string;
  next_followup_at: string;
  notes: string;
  normalized_phone?: string;
  normalized_email?: string;
  company_id?: string;
}

export const LeadCreate = () => {
  const { tenant } = useTenantContext();
  // Leads belong to one company: the numeric id of the selected company, or
  // null in the group view, where a company must be picked before saving.
  const tenantNumber = tenant?.tenant_id ?? null;
  const translate = useTranslate();
  const notify = useNotify();
  const { identity } = useGetIdentity();

  const [form, setForm] = useState<LeadFormData>({
    source: "",
    service: "",
    project_type: "",
    location: "",
    priority: "normal",
    estimated_value: "",
    next_followup_at: new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    ).toISOString(), // 7 days from now
    notes: "",
  });

  // Same phone or email already on a lead or contact of this company
  // (every company the person may add to in the group view).
  const { matches: duplicates } = useDuplicateCheck({
    tenantId: tenantNumber,
    phone: form.normalized_phone,
    email: form.normalized_email,
  });

  // Whether a company assignment rule would place this lead. When one does,
  // the person can let it choose the owner (the default) or keep the lead.
  const { data: ruleName = null } = useQuery({
    queryKey: ["lead-rule-for", tenantNumber, form.source || "manual"],
    queryFn: () => ruleForNewLead(tenantNumber as number, form.source),
    enabled: tenantNumber != null,
    retry: false,
  });
  const [useRule, setUseRule] = useState(true);
  const assignByRule = ruleName != null && useRule;

  // Create lead
  const handleCreate = async (values: LeadFormData) => {
    const tenantId = tenantNumber;
    if (!tenantId) {
      notify("Select a company before creating a lead", { type: "error" });
      return { success: false };
    }
    const title =
      [values.service, values.project_type, values.location]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" · ") || "New lead";
    try {
      // created_by / updated_by are set by the database from the session.
      const { data, error } = await supabase
        .from("leads")
        .insert({
          tenant_id: tenantId,
          title,
          source: values.source || "manual",
          service: values.service || null,
          project_type: values.project_type || null,
          location: values.location || null,
          priority: values.priority,
          estimated_value: values.estimated_value
            ? Number(values.estimated_value)
            : null,
          next_followup_at: values.next_followup_at,
          source_meta: {},
          stage: "NEW",
          // No owner lets the company's assignment rule pick one.
          owner_id: assignByRule
            ? null
            : typeof identity?.id === "number"
              ? identity.id
              : null,
          normalized_phone: values.normalized_phone?.toLowerCase() || null,
          normalized_email: values.normalized_email?.toLowerCase() || null,
          company_id: values.company_id ? Number(values.company_id) : null,
        })
        .select()
        .single();

      if (error) throw error;

      window.dispatchEvent(
        new CustomEvent("leadCreated", { detail: { lead: data } }),
      );
      notify(
        translate("crm.lead.created_successfully", { _: "Lead created" }),
        {
          type: "success",
        },
      );
      return { success: true, lead: data };
    } catch (err) {
      notify(
        err instanceof Error && err.message
          ? `${translate("crm.lead.create_failed", { _: "Lead could not be created" })}: ${err.message}`
          : translate("crm.lead.create_failed", {
              _: "Lead could not be created",
            }),
        { type: "error" },
      );
      return { success: false };
    }
  };

  const hasDuplicates = duplicates.length > 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{translate("crm.lead.create_lead")}</CardTitle>
        </CardHeader>

        <CardContent>
          {hasDuplicates && (
            <div className="mb-4">
              <DuplicateWarning matches={duplicates} />
            </div>
          )}

          {/* Form */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Left column */}
            <div>
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.source")}
                </label>
                <select
                  defaultValue={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">
                    {translate("crm.lead.select_source")}
                  </option>
                  <option value="website">
                    {translate("crm.lead.website_form")}
                  </option>
                  <option value="meta">
                    {translate("crm.lead.meta_campaign")}
                  </option>
                  <option value="whatsapp">
                    {translate("crm.lead.whatsapp")}
                  </option>
                  <option value="call">{translate("crm.lead.call")}</option>
                  <option value="referral">
                    {translate("crm.lead.referral")}
                  </option>
                  <option value="manual">
                    {translate("crm.lead.manual_entry")}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.service")}
                </label>
                <input
                  type="text"
                  defaultValue={form.service}
                  onChange={(e) =>
                    setForm({ ...form, service: e.target.value })
                  }
                  placeholder={translate("crm.lead.service_placeholder")}
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              {form.project_type && (
                <div>
                  <label className="block text-sm font-medium text-muted-foreground mb-2">
                    {translate("crm.lead.project_type")}
                  </label>
                  <input
                    type="text"
                    value={form.project_type || ""}
                    onChange={(e) =>
                      setForm({ ...form, project_type: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.location")}
                </label>
                <input
                  type="text"
                  value={form.location || ""}
                  onChange={(e) =>
                    setForm({ ...form, location: e.target.value })
                  }
                  placeholder={translate("crm.lead.location_placeholder")}
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Right column */}
            <div>
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.priority")}
                </label>
                <select
                  value={form.priority || "normal"}
                  onChange={(e) =>
                    setForm({ ...form, priority: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="normal">
                    {translate("crm.lead.priority_normal")}
                  </option>
                  <option value="high">
                    {translate("crm.lead.priority_high")}
                  </option>
                  <option value="urgent">
                    {translate("crm.lead.priority_urgent")}
                  </option>
                  <option value="critical">
                    {translate("crm.lead.priority_critical")}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.estimated_value")}
                </label>
                <input
                  type="number"
                  value={form.estimated_value || ""}
                  onChange={(e) =>
                    setForm({ ...form, estimated_value: e.target.value })
                  }
                  placeholder={translate(
                    "crm.lead.estimated_value_placeholder",
                  )}
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  step="100"
                />
                <p className="text-xs text-muted-foreground">AED</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.next_followup")}
                </label>
                <input
                  type="date"
                  value={form.next_followup_at || ""}
                  onChange={(e) =>
                    setForm({ ...form, next_followup_at: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Contact Information */}
            <div>
              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.phone")}
                </label>
                <input
                  type="tel"
                  value={form.normalized_phone || ""}
                  onChange={(e) =>
                    setForm({ ...form, normalized_phone: e.target.value })
                  }
                  placeholder="+971 50/52/55/58"
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  maxLength={20}
                />
                <p className="text-xs text-muted-foreground">
                  e.g., +971 50 123 4567
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.email")}
                </label>
                <input
                  type="email"
                  value={form.normalized_email || ""}
                  onChange={(e) =>
                    setForm({ ...form, normalized_email: e.target.value })
                  }
                  placeholder="example@domain.ae"
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  maxLength={100}
                />
                <p className="text-xs text-muted-foreground">Optional</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-muted-foreground mb-2">
                  {translate("crm.lead.company")}
                </label>
                <select
                  value={form.company_id || ""}
                  onChange={(e) =>
                    setForm({ ...form, company_id: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">
                    {translate("crm.lead.select_company")}
                  </option>
                  {/* Companies would be fetched from the organizations table */}
                </select>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="mt-4">
            <label className="block text-sm font-medium text-muted-foreground mb-2">
              {translate("crm.lead.notes")}
            </label>
            <textarea
              value={form.notes || ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={3}
              className="w-full px-3 py-2 rounded-md border text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-y"
              placeholder={translate("crm.lead.notes_placeholder")}
            ></textarea>
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-end gap-3">
          {ruleName != null && (
            <label className="mr-auto flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={useRule}
                onChange={(e) => setUseRule(e.target.checked)}
              />
              Assign automatically ({ruleName})
            </label>
          )}
          <button
            type="button"
            onClick={() => window.history.back()}
            className="py-2 px-4 rounded-md text-sm font-medium transition-colors hover:bg-muted/50 text-muted-foreground"
          >
            {translate("crm.general.cancel")}
          </button>
          <button
            type="button"
            onClick={() => handleCreate(form)}
            className="py-2 px-4 rounded-md text-sm font-medium transition-colors bg-primary/90 text-white hover:bg-primary/95"
          >
            {hasDuplicates ? "Save anyway" : translate("crm.lead.create")}
          </button>
        </CardFooter>
      </Card>
    </div>
  );
};
