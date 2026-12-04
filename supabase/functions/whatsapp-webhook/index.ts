import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface WebhookPayload {
  entry: Array<{
    changes: Array<{
      value: {
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          context?: {
            from: string;
            id: string;
          };
        }>;
        statuses?: Array<{
          status: string;
          message_id: string;
          error_code?: string;
          error_message?: string;
        }>;
      };
      field: string;
    }>;
    id: string;
    time: string;
  }>;
}

interface BotMatch {
  keywordId: string;
  responseText: string;
  responseType: "message" | "away" | "escalate";
}

// Constant-time HMAC-SHA256 signature verification for Meta WhatsApp Webhooks
async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expectedHash = signatureHeader.slice(7).trim();

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(rawBody),
  );

  const hashArray = Array.from(new Uint8Array(signatureBuffer));
  const computedHash = hashArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (computedHash.length !== expectedHash.length) {
    return false;
  }

  // Timing-safe constant-time string comparison
  let result = 0;
  for (let i = 0; i < computedHash.length; i++) {
    result |= computedHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return result === 0;
}

serve(async (req: Request) => {
  // Check for Meta verification request (GET)
  if (req.method === "GET") {
    const { searchParams } = new URL(req.url, "http://localhost");
    const mode = searchParams.get("hub.mode");
    const token = searchParams.get("hub.verify_token");
    const challenge = searchParams.get("hub.challenge");

    const expectedToken =
      Deno.env.get("WHATSAPP_VERIFY_TOKEN") || "groupcrm_wa_verify_token_2026";
    if (mode === "subscribe" && token === expectedToken) {
      return new Response(challenge ?? "", {
        headers: { "Content-Type": "text/plain" },
        status: 200,
      });
    }
    return new Response("Forbidden: Webhook verification failed", {
      status: 403,
    });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  // Read raw request body for HMAC validation before parsing JSON
  const rawBody = await req.text();
  const signatureHeader =
    req.headers.get("x-hub-signature-256") ||
    req.headers.get("X-Hub-Signature-256");
  const appSecret = Deno.env.get("WHATSAPP_APP_SECRET");

  if (appSecret) {
    const isValid = await verifyMetaSignature(
      rawBody,
      signatureHeader,
      appSecret,
    );
    if (!isValid) {
      console.warn(
        "WhatsApp Webhook: Rejected request due to invalid X-Hub-Signature-256 signature.",
      );
      return new Response(
        JSON.stringify({ error: "Unauthorized: Invalid webhook signature" }),
        {
          headers: { "Content-Type": "application/json" },
          status: 401,
        },
      );
    }
  } else {
    // In local dev without secret configured, require an explicit developer bypass header
    const devBypass = req.headers.get("x-dev-test-mode");
    if (devBypass !== "true") {
      console.warn(
        "WhatsApp Webhook: Rejected unauthenticated request without WHATSAPP_APP_SECRET.",
      );
      return new Response(
        JSON.stringify({
          error: "Unauthorized: Signature validation required",
        }),
        {
          headers: { "Content-Type": "application/json" },
          status: 401,
        },
      );
    }
  }

  let body: WebhookPayload;
  try {
    body = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return new Response(
      JSON.stringify({ error: "Bad Request: Malformed JSON payload" }),
      {
        headers: { "Content-Type": "application/json" },
        status: 400,
      },
    );
  }

  const supabaseUrl =
    Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(supabaseUrl, serviceKey);

  if (!body.entry || !Array.isArray(body.entry)) {
    return new Response(JSON.stringify({ status: "ignored_empty_entry" }), {
      status: 200,
    });
  }

  for (const entry of body.entry) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!value) continue;

      // Handle inbound customer messages
      if (value.messages) {
        for (const message of value.messages) {
          const { data: waMapping, error: mappingError } = await supabase
            .from("wa_id_mappings")
            .select("*")
            .eq("whatsapp_number", message.from)
            .maybeSingle();

          if (mappingError || !waMapping) {
            continue;
          }

          // Verify communication consent
          const { data: consent } = await supabase
            .from("wa_consent")
            .select("consented")
            .eq("organization_id", waMapping.organization_id)
            .eq("user_id", waMapping.user_id)
            .eq("channel", "whatsapp")
            .maybeSingle();

          if (!consent?.consented) {
            continue;
          }

          // Keyword bot matching
          const { data: botKeyword } = await supabase
            .from("wa_bot_keywords")
            .select("*")
            .eq("organization_id", waMapping.organization_id)
            .eq("is_active", true)
            .maybeSingle();

          let botResponse: BotMatch | null = null;
          if (botKeyword) {
            const keyword = botKeyword.keyword;
            const messageText = (message.text?.body || "").toLowerCase();
            const keywordLower = keyword.toLowerCase();

            if (
              messageText === keywordLower ||
              messageText.startsWith(keywordLower + " ") ||
              keywordLower.startsWith(messageText)
            ) {
              const { data: response } = await supabase
                .from("wa_bot_responses")
                .select("*")
                .eq("keyword_id", botKeyword.id)
                .eq("is_active", true)
                .maybeSingle();

              if (response) {
                let finalText = response.response_text;
                if (
                  response.variables &&
                  typeof response.variables === "object"
                ) {
                  for (const [k, v] of Object.entries(
                    response.variables as Record<string, string>,
                  )) {
                    finalText = finalText.replace(
                      new RegExp(`\\{\\{${k}\\}\\}`, "g"),
                      v,
                    );
                  }
                }
                botResponse = {
                  keywordId: botKeyword.id,
                  responseText: finalText,
                  responseType: response.response_type,
                };
              }
            }
          }

          // Log the message into internal messaging table
          await supabase.from("messages").insert({
            organization_id: waMapping.organization_id,
            sender_id: waMapping.user_id,
            recipient_id: waMapping.user_id,
            channel_type: "direct",
            channel_id: waMapping.id,
            subject: `WhatsApp from ${message.from}`,
            text: message.text?.body || "",
            timestamp: new Date().toISOString(),
          });
        }
      }

      // Handle message delivery status updates
      if (value.statuses) {
        for (const status of value.statuses) {
          await supabase.from("wa_message_status").upsert({
            message_id: status.message_id,
            status: status.status,
            error_code: status.error_code || null,
            error_message: status.error_message || null,
            delivered_at:
              status.status === "delivered" ? new Date().toISOString() : null,
            read_at: status.status === "read" ? new Date().toISOString() : null,
          });
        }
      }
    }
  }

  return new Response(JSON.stringify({ status: "processed", verified: true }), {
    headers: { "Content-Type": "application/json" },
    status: 200,
  });
});
