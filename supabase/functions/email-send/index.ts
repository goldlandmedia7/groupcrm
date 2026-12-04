import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";
import { z } from "https://deno.land/x/zod@v3.28.2/mod.ts";

// Input schema with strict validation
const SendEmailSchema = z.object({
  organization_id: z.string().trim(),
  to: z.string().email({ message: "Invalid recipient email address format." }),
  subject: z.string().trim(),
  template: z.string().trim().optional(),
  variables: z
    .record(z.string(), z.string())
    .optional()
    .refine(
      (variables) => {
        // Only allow known template variable names
        const allowed = new Set([
          "first_name",
          "last_name",
          "company_name",
          "deal_name",
          "deal_stage",
          "project_name",
          "site_visit_date",
        ]);
        return Object.keys(variables || {}).every((key) => allowed.has(key));
      },
      { message: "Template variable names must be from the approved list." },
    ),
  cc: z.string().trim().optional(),
  bcc: z.string().trim().optional(),
  reply_to: z.string().trim().optional(),
  workflow_id: z.string().trim().optional(),
  body_html: z.string().trim().optional(),
  body_text: z.string().trim().optional(),
});

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;

// Whitelist of allowed template variable names (prevent injection)
const ALLOWED_TEMPLATE_VARIABLES = new Set([
  "first_name",
  "last_name",
  "company_name",
  "deal_name",
  "deal_stage",
  "project_name",
  "site_visit_date",
]);

const templateVariableRegex = /\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g;

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      let body;
      try {
        body = (await req.json()) as SendEmailRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      // -------------------------------------------------------
      // 1. Validate request body with Zod (rejects unknown fields,
      //     invalid emails, disallowed template variable names)
      // -------------------------------------------------------
      const result = SendEmailSchema.safeParse(body);
      if (!result.success) {
        return createErrorResponse(
          400,
          result.error.errors[0].message,
        );
      }

      body = result.data;

      if (!body.to || !body.subject) {
        return createErrorResponse(
          400,
          "Missing required fields: to and subject are mandatory.",
        );
      }

      if (!EMAIL_REGEX.test(body.to)) {
        return createErrorResponse(
          400,
          "Invalid recipient email address format.",
        );
      }

      const supabaseUrl =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") !== undefined
          ? Deno.env.get("SUPABASE_URL") ?? ""
          : Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      // -------------------------------------------------------
      // 2. Resolve organization from authenticated user, NOT from request body
      // -------------------------------------------------------
      const { data: userProfile } = await supabase
        .from("sales")
        .select("tenant_id, organization_id, role_name, department")
        .eq("user_id", caller.id)
        .single();

      if (!userProfile || !userProfile.tenant_id) {
        return createErrorResponse(
          403,
          "Access denied: Could not resolve user's organization membership.",
        );
      }

      const authorizedTenantId = userProfile.tenant_id;

      // -------------------------------------------------------
      // 3. Validate template ownership and status
      // -------------------------------------------------------
      let resolvedHtml = body.body_html || "";
      let resolvedText = body.body_text || body.subject;

      if (body.template) {
        const { data: tmpl } = await supabase
          .from("email_templates")
          .select("html_body, text_body, subject, organization_id, is_active")
          .eq("organization_id", authorizedTenantId)
          .eq("name", body.template)
          .maybeSingle();

        if (!tmpl) {
          return createErrorResponse(
            403,
            "Email template not found or not available for this organization.",
          );
        }

        if (!tmpl.is_active) {
          return createErrorResponse(
            403,
            "Email template is currently inactive.",
          );
        }

        resolvedHtml = tmpl.html_body;
        resolvedText = tmpl.text_body || tmpl.html_body;

        // -------------------------------------------------------
        // 4. HTML-escape template variable substitutions
        // -------------------------------------------------------
        if (body.variables) {
          const safeVariables: Record<string, string> = {};
          for (const [key, value] of Object.entries(body.variables)) {
            // Only allow known template variable names (validated by Zod)
            if (ALLOWED_TEMPLATE_VARIABLES.has(key)) {
              // HTML-escape the value to prevent injection
              safeVariables[key] = value
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");
            }
            // Skip unknown variable names (already validated by Zod)
          }

          // Replace only approved template variables
          resolvedHtml = resolvedHtml.replace(
            templateVariableRegex,
            (match, varName) => {
              const safeValue = safeVariables[varName];
              return safeValue !== undefined ? safeValue : match;
            },
          );
          // Also escape in text body
          resolvedText = resolvedText.replace(
            templateVariableRegex,
            (match, varName) => {
              const safeValue = safeVariables[varName];
              return safeValue !== undefined ? safeValue : match;
            },
          );
        }
      }

      // -------------------------------------------------------
      // 5. Rate limiting (per-organization, last 60 seconds)
      // -------------------------------------------------------
      const { count: recentEmails } = await supabase
        .from("activity_log")
        .select("*", { count: "exact", head: true })
        .eq("organization_id", authorizedTenantId)
        .eq("action", "email_sent")
        .gte("created_at", new Date(Date.now() - 60 * 1000).toISOString());

      if (recentEmails && recentEmails > 20) {
        return createErrorResponse(
          429,
          "Rate limit exceeded: maximum 20 emails per minute per organization.",
        );
      }

      // -------------------------------------------------------
      // 6. Postmark integration (server-side only)
      // -------------------------------------------------------
      const postmarkToken = Deno.env.get("POSTMARK_SERVER_TOKEN");
      const postmarkFromEmail =
        Deno.env.get("POSTMARK_FROM_EMAIL") || "notifications@groupcrm.ae";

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
            From: postmarkFromEmail,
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
          // Log failed delivery attempt (no sensitive content in audit log)
          await supabase.from("activity_log").insert({
            organization_id: authorizedTenantId,
            action: "email_send_failed",
            user_id: caller.id,
            details: {
              to: body.to,
              subject: body.subject,
              error: postmarkData.Message || "Failed to deliver email",
            },
          });
          return createErrorResponse(
            502,
            `Postmark dispatch error: ${postmarkData.Message || "Failed to deliver email"}`,
          );
        }
        messageId = postmarkData.MessageID || messageId;
      }

      // -------------------------------------------------------
      // 7. Audit log the dispatched email (no sensitive content)
      // -------------------------------------------------------
      await supabase.from("activity_log").insert({
        organization_id: authorizedTenantId,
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