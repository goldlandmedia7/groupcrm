import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, OptionsMiddleware } from "../_shared/cors.ts";
import { UserMiddleware } from "../_shared/authentication.ts";
import { createErrorResponse } from "../_shared/utils.ts";

interface UploadRequest {
  organization_id: string;
  folder_id?: string;
  path: string; // relative path within the drive
  mime_type: string;
  file_data: string; // base64 encoded
  original_name?: string;
}

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
]);

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

// Sanitize and validate object storage path to prevent path traversal
function sanitizePath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== "string") return null;
  if (
    rawPath.includes("..") ||
    rawPath.includes("\0") ||
    rawPath.includes("\\")
  ) {
    return null;
  }
  const normalized = rawPath.replace(/^\/+/, "").replace(/\/+/g, "/").trim();
  return normalized || null;
}

serve(async (req: Request) => {
  return OptionsMiddleware(req, async (req) => {
    return UserMiddleware(req, async (req, caller) => {
      const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL") ?? "";
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabase = createClient(supabaseUrl, serviceKey);

      const url = new URL(req.url);
      const pathName = url.pathname;
      const orgId = url.searchParams.get("organization_id") || "";

      if (!orgId) {
        return createErrorResponse(400, "Missing organization_id parameter");
      }

      // Check caller's tenant/organization membership (authoritative tenant isolation)
      // Check both tenant_memberships (Group CRM standard) and user_company_memberships (legacy)
      const { data: tenantMember } = await supabase
        .from("tenant_memberships")
        .select("id, status")
        .eq("tenant_id", orgId)
        .eq("user_id", caller.id)
        .eq("status", "active")
        .maybeSingle();

      const { data: orgMember } = await supabase
        .from("user_company_memberships")
        .select("role")
        .eq("organization_id", orgId)
        .eq("user_id", caller.id)
        .maybeSingle();

      // Check if user is a system administrator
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
          "Access denied: Caller is not an authorized member of this organization",
        );
      }

      // --- UPLOAD ENDPOINT ---
      if (pathName.endsWith("/upload") && req.method === "POST") {
        let body: UploadRequest;
        try {
          body = (await req.json()) as UploadRequest;
        } catch {
          return createErrorResponse(400, "Invalid JSON payload");
        }

        if (body.organization_id !== orgId) {
          return createErrorResponse(
            403,
            "Organization ID mismatch between query and body",
          );
        }

        const safePath = sanitizePath(body.path);
        if (!safePath) {
          return createErrorResponse(
            400,
            "Invalid or unsafe file path: Path traversal detected",
          );
        }

        if (!ALLOWED_MIME_TYPES.has(body.mime_type)) {
          return createErrorResponse(
            415,
            "Unsupported Media Type: Disallowed file MIME type",
          );
        }

        const fileBuffer = Uint8Array.from(atob(body.file_data), (c) =>
          c.charCodeAt(0),
        );
        if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
          return createErrorResponse(
            413,
            "Payload Too Large: File exceeds 50MB limit",
          );
        }

        const sanitizedFileName = (body.original_name || "file")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 100);

        const storageKey = `${safePath}/${Date.now()}_${sanitizedFileName}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from(`drive_${body.organization_id}`)
          .upload(storageKey, fileBuffer, {
            contentType: body.mime_type,
            cacheControl: "3600",
          });

        if (uploadError) {
          return createErrorResponse(
            500,
            `Storage upload error: ${uploadError.message}`,
          );
        }

        // Generate a time-limited signed download URL (valid for 1 hour) instead of public URL
        const { data: signedUrlData, error: signError } = await supabase.storage
          .from(`drive_${body.organization_id}`)
          .createSignedUrl(storageKey, 3600);

        // Record file in database
        const { error: dbError } = await supabase.from("drive_files").insert({
          organization_id: body.organization_id,
          folder_id: body.folder_id || null,
          name: sanitizedFileName,
          original_name: sanitizedFileName,
          size_bytes: fileBuffer.length,
          mime_type: body.mime_type,
          storage_id: storageKey,
          path: safePath,
          created_by: caller.id,
        });

        if (dbError) {
          return createErrorResponse(
            500,
            "Storage upload succeeded but database record creation failed",
          );
        }

        // Audit log entry
        await supabase.from("drive_activity_log").insert({
          organization_id: body.organization_id,
          action: "upload",
          user_id: caller.id,
          details: {
            storage_key: storageKey,
            mime_type: body.mime_type,
            size: fileBuffer.length,
          },
        });

        return new Response(
          JSON.stringify({
            success: true,
            storage_url: signedUrlData?.signedUrl,
            file_id: storageKey,
          }),
          {
            headers: {
              "Content-Type": "application/json",
              ...getCorsHeaders(req),
            },
            status: 200,
          },
        );
      }

      // --- DOWNLOAD ENDPOINT ---
      if (pathName.endsWith("/download") && req.method === "GET") {
        const fileId = url.searchParams.get("file_id") || "";
        if (!fileId) {
          return createErrorResponse(400, "Missing file_id parameter");
        }

        const { data: fileData, error: fileError } = await supabase
          .from("drive_files")
          .select("*")
          .eq("id", fileId)
          .eq("organization_id", orgId)
          .maybeSingle();

        if (fileError || !fileData) {
          return createErrorResponse(
            404,
            "File not found or access denied in this organization",
          );
        }

        const storageName = fileData.storage_id;
        const { data: downloadData, error: downloadError } =
          await supabase.storage.from(`drive_${orgId}`).download(storageName);

        if (downloadError || !downloadData) {
          return createErrorResponse(
            500,
            `Download error: ${downloadError?.message || "File unavailable"}`,
          );
        }

        await supabase.from("drive_activity_log").insert({
          organization_id: orgId,
          action: "download",
          user_id: caller.id,
          details: { file_id: fileId, original_name: fileData.original_name },
        });

        return new Response(downloadData, {
          headers: {
            "Content-Type": fileData.mime_type || "application/octet-stream",
            "Content-Disposition": `attachment; filename="${fileData.original_name}"`,
            ...getCorsHeaders(req),
          },
        });
      }

      // --- LIST ENDPOINT ---
      if (pathName.endsWith("/list") && req.method === "GET") {
        const folderId = url.searchParams.get("folder_id") || "";
        let query = supabase
          .from("drive_files")
          .select("*")
          .eq("organization_id", orgId);
        if (folderId) {
          query = query.eq("folder_id", folderId);
        } else {
          query = query.is("folder_id", null);
        }

        const { data: files, error: listError } = await query.order(
          "created_at",
          { ascending: false },
        );
        if (listError) {
          return createErrorResponse(500, listError.message);
        }

        return new Response(JSON.stringify({ files }), {
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(req),
          },
          status: 200,
        });
      }

      return createErrorResponse(404, "Endpoint not found");
    });
  });
});
