import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { sql } from "https://esm.sh/kysely@0.27.2";
import { UserMiddleware } from "../_shared/authentication.ts";
import { db } from "../_shared/db.ts";
import { supabaseAdmin } from "../_shared/supabaseAdmin.ts";
import {
  getCandidateNames,
  getPrivateCandidateNames,
  NOTE_FILES_BUCKET,
  type WebhookPayload,
} from "./candidateNames.ts";

const ATTACHMENTS_BUCKET =
  Deno.env.get("VITE_ATTACHMENTS_BUCKET") || "attachments";

// The note triggers call this function when a note is updated or deleted,
// sending the note as it was before the change.
//
// Any logged-in user can call this endpoint with a made-up payload, so the
// payload is not trusted: its attachments are only files we *may* delete.
// Each of them is deleted only if no row of the database still uses it, in any
// company. At worst, a caller can delete files that nothing uses anymore.
const deleteNoteAttachments = async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method Not Allowed" }, 405);
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const publicNames = getCandidateNames(payload);
  const privateNames = getPrivateCandidateNames(payload);

  try {
    const deleted =
      (await removeFiles(
        ATTACHMENTS_BUCKET,
        publicNames.length ? await getUnreferencedNames(publicNames) : [],
      )) +
      (await removeFiles(
        NOTE_FILES_BUCKET,
        privateNames.length
          ? await getUnreferencedPrivateNames(privateNames)
          : [],
      ));
    return jsonResponse({ status: "ok", deleted });
  } catch (error) {
    console.error("Failed to delete note attachments", { error });
    return jsonResponse({ error: "Failed to delete note attachments" }, 500);
  }
};

const removeFiles = async (bucket: string, paths: string[]) => {
  if (paths.length === 0) return 0;
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .remove(paths);
  if (error) throw error;
  return data.length;
};

Deno.serve(async (req: Request) =>
  UserMiddleware(req, async (req: Request) => deleteNoteAttachments(req)),
);

// Returns the files that no row uses anymore, among the given ones.
//
// A file counts as used when its number (`0.8262106278726917` for
// `0.8262106278726917.pdf`) appears anywhere in one of the columns listed in
// `refs`. We search for the number only, because the extension may be
// URL-encoded in a stored URL.
//
// This runs after the note change is saved, so the edited note is checked with
// its new attachments: a file the note still has is kept.
const getUnreferencedNames = async (names: string[]): Promise<string[]> => {
  const { rows } = await sql<{ name: string }>`
    with candidates as (
      select name, substring(name from '^0\\.[0-9]+') as stem
      from jsonb_array_elements_text(${JSON.stringify(names)}::jsonb) as name
    ),
    refs as (
      select attachments::text as text
      from public.contact_notes
      union all
      select attachments::text from public.deal_notes
      union all
      select logo::text from public.organizations
      union all
      select avatar::text from public.contacts
      union all
      select avatar::text from public.sales
      union all
      select config::text from public.configuration
    )
    select c.name
    from candidates c
    where not exists (
      select 1 from refs where strpos(refs.text, c.stem) > 0
    )
  `.execute(db);

  return rows.map((row) => row.name);
};

// Returns the private files that no note uses anymore, among the given ones.
const getUnreferencedPrivateNames = async (
  names: string[],
): Promise<string[]> => {
  const { rows } = await sql<{ name: string }>`
    select c.name
    from jsonb_array_elements_text(${JSON.stringify(names)}::jsonb) as c(name)
    where not exists (
      select 1 from public.contact_notes n
      where public.crm_note_file_paths(n.attachments) @> array[c.name]
    )
    and not exists (
      select 1 from public.deal_notes n
      where public.crm_note_file_paths(n.attachments) @> array[c.name]
    )
  `.execute(db);

  return rows.map((row) => row.name);
};

const jsonResponse = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
