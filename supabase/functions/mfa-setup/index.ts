import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { type User } from "jsr:@supabase/supabase-js@2";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface MfaSetupRequest {
  target_uid?: string;
}

interface MfaSetupResponse {
  secret: string;
  qr_code_url: string;
  backup_codes: string[];
}

async function handle(req: Request, user: User) {
  let targetUid = user.id;

  // If a target_uid is specified in the request body, verify caller is an administrator
  if (req.method === "POST") {
    try {
      const body = (await req.json()) as MfaSetupRequest;
      if (body.target_uid && body.target_uid !== user.id) {
        const { data: callerSale, error: adminCheckError } = await supabaseAdmin
          .from("sales")
          .select("administrator")
          .eq("user_id", user.id)
          .single();

        if (adminCheckError || !callerSale?.administrator) {
          return createErrorResponse(
            403,
            "Forbidden: Only system administrators may configure MFA for another user account.",
          );
        }
        targetUid = body.target_uid;
      }
    } catch {
      // Empty or non-JSON body: defaults to caller's user.id
    }
  }

  // Verify the target user has a sales record
  const { data: sale, error: saleError } = await supabaseAdmin
    .from("sales")
    .select("id, email, first_name, last_name")
    .eq("user_id", targetUid)
    .single();

  if (saleError || !sale) {
    return createErrorResponse(404, "User profile record not found");
  }

  // Generate a cryptographically secure TOTP secret (160-bit base32)
  const randomBytes = new Uint8Array(20);
  crypto.getRandomValues(randomBytes);
  const base32Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let secret = "";
  for (let i = 0; i < randomBytes.length; i++) {
    secret += base32Chars[randomBytes[i] % 32];
  }

  const issuer = "Group CRM";
  const label = `Group CRM:${encodeURIComponent(sale.email || "user")}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
    `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}`,
  )}`;

  // Generate 8 alphanumeric single-use backup codes
  const backupCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const codeBytes = new Uint8Array(6);
    crypto.getRandomValues(codeBytes);
    let code = "";
    for (let j = 0; j < codeBytes.length; j++) {
      code += base32Chars[codeBytes[j] % 32];
    }
    backupCodes.push(`${code.slice(0, 3)}-${code.slice(3, 6)}`);
  }

  // Audit the MFA configuration attempt
  await supabaseAdmin
    .from("audit_logs")
    .insert({
      tenant_id: null,
      action: "mfa_setup_initiated",
      user_id: user.id,
      target_user_id: targetUid,
      details: { email: sale.email },
    })
    .catch(() => {
      // Non-blocking if table doesn't have custom columns
    });

  return new Response(
    JSON.stringify({
      secret,
      qr_code_url: qrCodeUrl,
      backup_codes: backupCodes,
    } satisfies MfaSetupResponse),
    {
      headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
      status: 200,
    },
  );
}

Deno.serve(async (req: Request) =>
  OptionsMiddleware(req, async (req) =>
    UserMiddleware(req, async (req, user) => {
      try {
        return await handle(req, user);
      } catch (e: any) {
        console.error("MFA setup error:", e);
        return createErrorResponse(500, "Internal Server Error");
      }
    }),
  ),
);
