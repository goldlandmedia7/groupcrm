import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface SendWhatsAppMessageRequest {
  to: string; // E.164 formatted number
  template_id: string;
  language_code?: string;
  variables?: (string | number)[];
}

const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      let body: SendWhatsAppMessageRequest;
      try {
        body = (await req.json()) as SendWhatsAppMessageRequest;
      } catch {
        return createErrorResponse(400, "Invalid JSON payload");
      }

      const normalizedTo = (body.to || "").trim().replace(/\s+/g, "");
      if (!PHONE_REGEX.test(normalizedTo) || !body.template_id) {
        return createErrorResponse(
          400,
          "Invalid recipient phone number (E.164 required) or missing template_id",
        );
      }

      // Derive user identity strictly from verified JWT
      const { data: waMapping, error: waError } = await supabase
        .from("wa_id_mappings")
        .select("*")
        .eq("user_id", caller.id)
        .maybeSingle();

      if (waError || !waMapping) {
        return createErrorResponse(
          403,
          "WhatsApp not configured for authenticated user",
        );
      }

      const { data: consent, error: consentError } = await supabase
        .from("wa_consent")
        .select("consented")
        .eq("organization_id", waMapping.organization_id)
        .eq("user_id", waMapping.user_id)
        .eq("channel", "whatsapp")
        .maybeSingle();

      if (consentError || !consent?.consented) {
        return createErrorResponse(403, "No WhatsApp consent");
      }

      const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
      const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
      if (!phoneNumberId || !accessToken) {
        return createErrorResponse(
          503,
          "WhatsApp Cloud API credentials not configured",
        );
      }

      const url = `https://graph.facebook.com/v17.0/${phoneNumberId}/messages`;

      const payload = {
        messaging_product: "whatsapp",
        to: normalizedTo,
        type: "template",
        template: {
          name: body.template_id,
          language: { code: body.language_code || "en_US" },
          components:
            body.variables?.map((v) => ({
              type: "body",
              parameters: [{ type: "text", text: String(v) }],
            })) || [],
        },
      };

      const fetchResponse = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await fetchResponse.json();

      if (fetchResponse.ok) {
        await supabase.from("wa_message_status").insert({
          organization_id: waMapping.organization_id,
          message_id: result.messages?.[0]?.id || result.messages?.[0],
          to_number: normalizedTo,
          status: "sent",
        });

        await supabase.from("messages").insert({
          organization_id: waMapping.organization_id,
          sender_id: waMapping.user_id,
          recipient_id: waMapping.user_id,
          channel_type: "direct",
          channel_id: waMapping.id,
          text: `WhatsApp template: ${body.template_id}`,
          timestamp: new Date().toISOString(),
        });
      }

      return new Response(JSON.stringify({ result, sent: fetchResponse.ok }), {
        headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
        status: fetchResponse.ok ? 200 : 502,
      });
    });
  });
});
