import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface SendSMSRequest {
  organization_id: string;
  to: string; // E.164 formatted number, e.g. +971501234567
  message: string;
  template?: string;
  variables?: Record<string, string>;
  from?: string;
  workflow_id?: string;
}

const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      let body: SendSMSRequest;
      try {
        body = (await req.json()) as SendSMSRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (!body.organization_id || !body.to || !body.message) {
        return createErrorResponse(
          400,
          "Missing required fields: organization_id, to, and message are mandatory.",
        );
      }

      const normalizedTo = body.to.trim().replace(/\s+/g, "");
      if (!PHONE_REGEX.test(normalizedTo)) {
        return createErrorResponse(
          400,
          "Invalid phone number: Must be E.164 format (e.g. +971501234567)",
        );
      }

      const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      // Verify caller is an active member of this organization/tenant
      const { data: tenantMember } = await supabase
        .from("tenant_memberships")
        .select("id, status")
        .eq("tenant_id", body.organization_id)
        .eq("user_id", caller.id)
        .eq("status", "active")
        .maybeSingle();

      const { data: orgMember } = await supabase
        .from("user_company_memberships")
        .select("role")
        .eq("organization_id", body.organization_id)
        .eq("user_id", caller.id)
        .maybeSingle();

      const { data: adminSale } = await supabase
        .from("sales")
        .select("administrator")
        .eq("user_id", caller.id)
        .maybeSingle();

      const isAuthorized =
        !!tenantMember || !!orgMember || !!adminSale?.administrator;
      if (!isAuthorized) {
        return createErrorResponse(
          403,
          "Access denied: Caller is not an authorized member of this organization.",
        );
      }

      // Check communication consent
      const { data: consent } = await supabase
        .from("wa_consent")
        .select("consented")
        .eq("organization_id", body.organization_id)
        .eq("channel", "sms")
        .maybeSingle();

      if (consent && consent.consented === false) {
        return createErrorResponse(
          403,
          "SMS dispatch blocked: Recipient has revoked communication consent.",
        );
      }

      const twilioSid = Deno.env.get("TWILIO_SID");
      const twilioToken = Deno.env.get("TWILIO_AUTH_TOKEN");
      const twilioNumber = Deno.env.get("TWILIO_FROM_NUMBER");

      let sid = `sms_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

      if (twilioSid && twilioToken && twilioNumber) {
        const fetchResponse = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
          {
            method: "POST",
            auth: { username: twilioSid, password: twilioToken },
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              To: normalizedTo,
              From: twilioNumber || body.from || "",
              Body: body.message.slice(0, 320), // 2 SMS segment limit
            }),
          },
        );

        const result = await fetchResponse.json();
        if (!fetchResponse.ok) {
          return createErrorResponse(
            502,
            `SMS Gateway Error: ${result.message || "Failed to deliver SMS"}`,
          );
        }
        sid = result.sid || sid;
      }

      // Audit log the dispatched SMS
      await supabase.from("activity_log").insert({
        organization_id: body.organization_id,
        action: "sms_sent",
        user_id: caller.id,
        details: {
          to: normalizedTo,
          message_length: body.message.length,
          sid: sid,
          workflow_id: body.workflow_id,
        },
      });

      return new Response(
        JSON.stringify({
          success: true,
          sid: sid,
          recipient: normalizedTo,
          sent_at: new Date().toISOString(),
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 200,
        },
      );
    });
  });
});
