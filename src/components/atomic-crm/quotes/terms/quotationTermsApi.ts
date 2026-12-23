import { isSupabaseBackendAvailable } from "../../meetings/livekitService";
import { getSupabaseClient } from "../../providers/supabase/supabase";
import type {
  QuotationTermsVersion,
  QuoteTermsContent,
  QuoteTermsSnapshot,
} from "../../types";
import { DEMO_TERMS } from "./defaultTerms";

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export const termsSnapshotOf = (
  version: Pick<QuotationTermsVersion, "version"> & QuoteTermsContent,
): QuoteTermsSnapshot => ({
  version: version.version,
  introduction: version.introduction,
  preamble: version.preamble,
  clauses: version.clauses,
  closing: version.closing,
  signatory_name: version.signatory_name,
  signatory_title: version.signatory_title,
});

/**
 * The company's published master terms, which a new quotation will carry.
 * Null when the company has not published any. The demo uses Goldland's.
 */
export const fetchPublishedTerms = async (
  tenantId: number,
): Promise<QuoteTermsSnapshot | null> => {
  if (!isSupabaseBackendAvailable()) return tenantId === 1 ? DEMO_TERMS : null;
  const { data, error } = await getSupabaseClient()
    .from("quotation_terms_versions")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .maybeSingle();
  fail(error);
  return data ? termsSnapshotOf(data as QuotationTermsVersion) : null;
};

/** Every version of a company's terms, newest first (drafts need the permission). */
export const fetchTermsVersions = async (
  tenantId: number,
): Promise<QuotationTermsVersion[]> => {
  const { data, error } = await getSupabaseClient()
    .from("quotation_terms_versions")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("version", { ascending: false });
  fail(error);
  return (data ?? []) as QuotationTermsVersion[];
};

export interface TermsDraftInput extends QuoteTermsContent {
  change_note: string;
}

/** Saves the company's draft, creating it when there is none. */
export const saveTermsDraft = async (
  tenantId: number,
  draftId: number | null,
  input: TermsDraftInput,
): Promise<QuotationTermsVersion> => {
  const client = getSupabaseClient().from("quotation_terms_versions");
  const { data, error } = draftId
    ? await client.update(input).eq("id", draftId).select("*").single()
    : await client
        .insert({ ...input, tenant_id: tenantId })
        .select("*")
        .single();
  fail(error);
  return data as QuotationTermsVersion;
};

export const discardTermsDraft = async (draftId: number): Promise<void> => {
  const { error } = await getSupabaseClient()
    .from("quotation_terms_versions")
    .delete()
    .eq("id", draftId);
  fail(error);
};

export const publishTermsDraft = async (draftId: number): Promise<void> => {
  const { error } = await getSupabaseClient().rpc(
    "crm_publish_quotation_terms",
    { _version_id: draftId },
  );
  fail(error);
};

/** Copies an earlier version into the draft; returns the draft's id. */
export const restoreTermsVersion = async (
  versionId: number,
): Promise<number> => {
  const { data, error } = await getSupabaseClient().rpc(
    "crm_restore_quotation_terms",
    { _version_id: versionId },
  );
  fail(error);
  return Number(data);
};

export type SnippetKind = "scope" | "exclusion";

export interface QuoteSnippet {
  id: number;
  tenant_id: number;
  kind: SnippetKind;
  text: string;
  created_by: string | null;
}

export const fetchSnippets = async (
  tenantId: number,
  kind: SnippetKind,
): Promise<QuoteSnippet[]> => {
  if (!isSupabaseBackendAvailable()) return [];
  const { data, error } = await getSupabaseClient()
    .from("quotation_snippets")
    .select("id,tenant_id,kind,text,created_by")
    .eq("tenant_id", tenantId)
    .eq("kind", kind)
    .order("text");
  fail(error);
  return (data ?? []) as QuoteSnippet[];
};

export const saveSnippet = async (
  tenantId: number,
  kind: SnippetKind,
  text: string,
): Promise<void> => {
  const { error } = await getSupabaseClient()
    .from("quotation_snippets")
    .upsert(
      { tenant_id: tenantId, kind, text: text.trim() },
      { onConflict: "tenant_id,kind,text", ignoreDuplicates: true },
    );
  fail(error);
};

/** Rejects when nothing was deleted (someone else's suggestion). */
export const deleteSnippet = async (id: number): Promise<void> => {
  const { data, error } = await getSupabaseClient()
    .from("quotation_snippets")
    .delete()
    .eq("id", id)
    .select("id");
  fail(error);
  if (!data?.length) throw new Error("Suggestion not deleted.");
};
