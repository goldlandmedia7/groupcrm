// Gives a signed-in user a short-lived link to one CRM file.
//
// 1. The session is verified (UserMiddleware).
// 2. The file is read AS THE USER, so row security decides whether they may
//    see it (project access, or Company Drive access, same company).
// 3. Only then is a 5-minute signed link created with the service role, and
//    the download is written to the audit log.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { resolveAuthClientKey } from "../_shared/authToken.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import { createErrorResponse } from "../_shared/utils.ts";
import {
  downloadFileName,
  opensInline,
  parseDownloadRequest,
  SIGNED_URL_SECONDS,
} from "../_shared/fileDownload.ts";

const BUCKET = "crm-files";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

serve((req: Request) =>
  OptionsMiddleware(req, (req) =>
    UserMiddleware(req, async (req, caller) => {
      if (req.method !== "POST") {
        return createErrorResponse(405, "Method Not Allowed");
      }

      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return createErrorResponse(400, "Send a JSON body with file_id.");
      }
      const request = parseDownloadRequest(body);
      if (!request.ok) return createErrorResponse(400, request.message);

      const anonKey = resolveAuthClientKey((name) => Deno.env.get(name));
      if (!SUPABASE_URL || !anonKey) {
        console.error(
          "file-download: SUPABASE_URL or the public key is missing.",
        );
        return createErrorResponse(500, "Downloads are not configured.");
      }

      // Row security, as the caller, decides whether the file is visible.
      const asCaller = createClient(SUPABASE_URL, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: { Authorization: req.headers.get("Authorization") ?? "" },
        },
      });
      const { data: file, error: readError } = await asCaller
        .from("files")
        .select("id, name, extension, storage_path, status, deleted_at")
        .eq("id", request.fileId)
        .maybeSingle();
      if (readError) {
        console.error("file-download: reading the file failed", readError);
        return createErrorResponse(500, "The file could not be opened.");
      }
      if (!file || file.status !== "ready" || file.deleted_at) {
        return createErrorResponse(404, "That file was not found.");
      }

      const inline = opensInline(request.mode, file.extension);
      const { data: signed, error: signError } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUrl(
          file.storage_path,
          SIGNED_URL_SECONDS,
          inline ? undefined : { download: downloadFileName(file.name) },
        );
      if (signError || !signed?.signedUrl) {
        console.error("file-download: signing failed", signError);
        return createErrorResponse(500, "The file could not be opened.");
      }

      const { error: auditError } = await supabaseAdmin.rpc(
        "crm_file_record_download",
        { _actor_id: caller.id, _file_id: file.id },
      );
      if (auditError) {
        // Every download is audited: no audit, no link.
        console.error("file-download: audit failed", auditError);
        return createErrorResponse(500, "The file could not be opened.");
      }

      return new Response(
        JSON.stringify({
          url: signed.signedUrl,
          expires_in: SIGNED_URL_SECONDS,
          inline,
        }),
        {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
        },
      );
    }),
  ),
);
