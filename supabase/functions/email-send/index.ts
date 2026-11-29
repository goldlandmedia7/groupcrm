import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface SendEmailRequest {
  organization_id: string;
  to: string;
  subject: string;
  template?: string;
  variables?: Record<string, string>;
  cc?: string;
  bcc?: string;
  reply_to?: string;
  workflow_id?: string;
  body_html?: string;
  body_text?: string;
}

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      let body: SendEmailRequest;
      try {
        body = (await req.json()) as SendEmailRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      if (!body.organization_id || !body.to || !body.subject) {
        return createErrorResponse(
          400,
          "Missing required fields: organization_id, to, and subject are mandatory.",
        );
      }

      if (!EMAIL_REGEX.test(body.to)) {
        return createErrorResponse(
          400,
          "Invalid recipient email address format.",
        );
      }

      const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      // Verify caller is an active member of this organization/tenant
      const { data: tenantMember } = await supabase
        .from("tenant_memberships")
        .select("id, status, role_id")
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

      // Check communication preferences if configured
      const { data: preferences } = await supabase
        .from("communication_preferences")
        .select("can_receive_email")
        .eq("organization_id", body.organization_id)
        .eq("user_id", caller.id)
        .maybeSingle();

      if (preferences && preferences.can_receive_email === false) {
        return createErrorResponse(
          403,
          "Email delivery disabled by organization communication policy.",
        );
      }

      // Resolve email template if specified
      let resolvedHtml = body.body_html || "";
      let resolvedText = body.body_text || body.subject;

      if (body.template) {
        const { data: tmpl } = await supabase
          .from("email_templates")
          .select("html_body, text_body, subject")
          .eq("organization_id", body.organization_id)
          .eq("name", body.template)
          .maybeSingle();

        if (tmpl) {
          resolvedHtml = tmpl.html_body;
          resolvedText = tmpl.text_body || tmpl.html_body;
          if (body.variables) {
            for (const [k, v] of Object.entries(body.variables)) {
              const regex = new RegExp(`\\{\\{${k}\\}\\}`, "g");
              resolvedHtml = resolvedHtml.replace(regex, v);
              resolvedText = resolvedText.replace(regex, v);
            }
          }
        }
      }

      // In production, integrate with Postmark or Zoho SMTP
      // For testing and local development, log to activity_log and return success
      const postmarkToken = Deno.env.get("POSTMARK_SERVER_TOKEN");
      let messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

      if (postmarkToken) {
        const postmarkRes = await fetch("https://api.postmarkapp.com/email", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-Postmark-Server-Token": postmarkToken,
          },
          body: JSON.stringify({
            From:
              Deno.env.get("POSTMARK_FROM_EMAIL") ||
              "notifications@groupcrm.ae",
            To: body.to,
            Subject: body.subject,
            HtmlBody: resolvedHtml,
            TextBody: resolvedText,
            Cc: body.cc,
            Bcc: body.bcc,
            ReplyTo: body.reply_to,
          }),
        });

        const postmarkData = await postmarkRes.json();
        if (!postmarkRes.ok) {
          return createErrorResponse(
            502,
            `Postmark dispatch error: ${postmarkData.Message || "Failed to deliver email"}`,
          );
        }
        messageId = postmarkData.MessageID || messageId;
      }

      // Audit log the dispatched email
      await supabase.from("activity_log").insert({
        organization_id: body.organization_id,
        action: "email_sent",
        user_id: caller.id,
        details: {
          to: body.to,
          subject: body.subject,
          template: body.template,
          message_id: messageId,
        },
      });

      return new Response(
        JSON.stringify({
          success: true,
          message_id: messageId,
          recipient: body.to,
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
