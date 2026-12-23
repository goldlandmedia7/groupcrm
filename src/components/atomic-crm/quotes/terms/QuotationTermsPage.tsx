import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useCanAccess, useGetList, useNotify } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, History, PencilLine, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useActiveTenant } from "@/hooks/useTenant";
import type {
  QuotationTermsVersion,
  QuoteTermsContent,
  Sale,
} from "../../types";
import { useConfirmDialog } from "../../misc/useConfirmDialog";
import { errorMessage } from "../../misc/validation/formErrors";
import { isSupabaseBackendAvailable } from "../../meetings/livekitService";
import { TableSkeleton } from "../../misc/Skeletons";
import { DEMO_TERMS } from "./defaultTerms";
import {
  discardTermsDraft,
  fetchTermsVersions,
  publishTermsDraft,
  restoreTermsVersion,
  saveTermsDraft,
} from "./quotationTermsApi";
import { TermsPreview } from "./TermsPreview";
import { TermsDraftForm, type DraftState } from "./TermsDraftForm";

const STATUS_STYLE: Record<QuotationTermsVersion["status"], string> = {
  draft: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  published: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  archived: "bg-muted text-muted-foreground",
};

const formatWhen = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-AE", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

const contentOf = (v: QuoteTermsContent): QuoteTermsContent => ({
  introduction: v.introduction,
  preamble: v.preamble,
  clauses: v.clauses,
  closing: v.closing,
  signatory_name: v.signatory_name,
  signatory_title: v.signatory_title,
});

/**
 * Master "General terms & conditions" for quotations, per company:
 * edit a draft, preview it, publish it as the next version, and review or
 * restore earlier versions. Others see the published terms read-only.
 */
export const QuotationTermsPage = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { tenant, tenants } = useActiveTenant();
  const companies = useMemo(
    () => tenants.filter((t) => t.tenant_id != null),
    [tenants],
  );
  const [tenantId, setTenantId] = useState<number>(
    tenant?.tenant_id ?? companies[0]?.tenant_id ?? 1,
  );
  const [viewing, setViewing] = useState<QuotationTermsVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const isLive = isSupabaseBackendAvailable();
  const { canAccess: canManage = false } = useCanAccess({
    resource: "quotation_terms",
    action: "manage",
  });

  const queryKey = ["quotation-terms", "versions", tenantId];
  const { data: versions = [], isPending } = useQuery({
    queryKey,
    queryFn: () => fetchTermsVersions(tenantId),
    enabled: isLive,
  });
  const draft = versions.find((v) => v.status === "draft") ?? null;
  const published = versions.find((v) => v.status === "published") ?? null;

  const userIds = [
    ...new Set(
      versions
        .flatMap((v) => [v.published_by, v.updated_by, v.created_by])
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: people = [] } = useGetList<Sale>(
    "sales",
    {
      filter: { "user_id@in": `(${userIds.join(",")})` },
      pagination: { page: 1, perPage: userIds.length || 1 },
    },
    { enabled: userIds.length > 0, meta: { persist: false } },
  );
  const nameOf = (id: string | null) => {
    const person = people.find((p) => p.user_id === id);
    return person
      ? `${person.first_name ?? ""} ${person.last_name ?? ""}`.trim()
      : id
        ? "A colleague"
        : "System";
  };

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["quotation-terms"] });

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      notify(success, { type: "success" });
      return true;
    } catch (cause) {
      notify(errorMessage(cause, "That did not work. Try again."), {
        type: "error",
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = (state: DraftState) =>
    run(
      () => saveTermsDraft(tenantId, draft?.id ?? null, state),
      draft ? "Draft saved" : "Draft started",
    );

  const publish = async (state: DraftState) => {
    const nextVersion = draft?.version ?? (versions[0]?.version ?? 0) + 1;
    const ok = await confirm({
      title: `Publish version ${nextVersion}?`,
      body: "New quotations will use these terms from now on. Quotations already created keep the terms they were issued with.",
      confirmLabel: `Publish version ${nextVersion}`,
    });
    if (!ok) return;
    await run(async () => {
      const saved = await saveTermsDraft(tenantId, draft?.id ?? null, state);
      await publishTermsDraft(saved.id);
    }, `Version ${nextVersion} published`);
  };

  const discard = async () => {
    if (!draft) return;
    const ok = await confirm({
      title: "Discard the draft?",
      body: "Your unpublished changes will be deleted. The published terms stay as they are.",
      confirmLabel: "Discard draft",
    });
    if (ok) await run(() => discardTermsDraft(draft.id), "Draft discarded");
  };

  const restore = async (version: QuotationTermsVersion) => {
    const ok = await confirm({
      title: `Restore version ${version.version}?`,
      body: draft
        ? "Its text replaces your current draft. Nothing changes for quotations until you publish."
        : "Its text becomes a new draft. Nothing changes for quotations until you publish.",
      confirmLabel: `Restore version ${version.version}`,
    });
    if (ok) {
      const done = await run(
        () => restoreTermsVersion(version.id),
        `Version ${version.version} copied into the draft`,
      );
      if (done) setViewing(null);
    }
  };

  const companyName =
    companies.find((c) => c.tenant_id === tenantId)?.legal_name ?? "";

  return (
    <div className="w-full space-y-5 pb-16">
      {confirmDialog}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <Link
            to="/quotes"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quotations
          </Link>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            General terms &amp; conditions
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            One master template per company, added to every new quotation.
            Scope, exclusions and payment terms are written for each quotation.
          </p>
        </div>
        <select
          aria-label="Company"
          value={tenantId}
          onChange={(e) => {
            setTenantId(Number(e.target.value));
            setViewing(null);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
        >
          {companies.map((company) => (
            <option key={company.id} value={company.tenant_id ?? ""}>
              {company.legal_name || company.name}
            </option>
          ))}
        </select>
      </div>

      {!isLive ? (
        <Card className="space-y-3 p-5 text-xs">
          <p className="text-muted-foreground">
            Demo mode: these are Goldland's terms. Connect the database to edit
            and publish versions.
          </p>
          <TermsPreview content={DEMO_TERMS} companyName={companyName} />
        </Card>
      ) : isPending ? (
        <TableSkeleton label="Loading the general terms" columns={3} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_20rem]">
          <div className="min-w-0">
            {viewing ? (
              <Card className="space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    Version {viewing.version} ({viewing.status})
                  </h2>
                  <div className="flex gap-2">
                    {canManage && viewing.status !== "draft" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        disabled={busy}
                        onClick={() => void restore(viewing)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore into draft
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setViewing(null)}
                    >
                      Close
                    </Button>
                  </div>
                </div>
                <TermsPreview
                  content={contentOf(viewing)}
                  companyName={companyName}
                />
              </Card>
            ) : canManage ? (
              <TermsDraftForm
                key={`${tenantId}-${draft?.id ?? "new"}-${draft?.updated_at ?? published?.id ?? ""}`}
                initial={
                  draft
                    ? {
                        ...contentOf(draft),
                        change_note: draft.change_note ?? "",
                      }
                    : published
                      ? { ...contentOf(published), change_note: "" }
                      : {
                          introduction: "",
                          preamble: "",
                          clauses: [],
                          closing: "",
                          signatory_name: "",
                          signatory_title: "",
                          change_note: "",
                        }
                }
                hasDraft={Boolean(draft)}
                draftVersion={draft?.version ?? (versions[0]?.version ?? 0) + 1}
                publishedVersion={published?.version ?? null}
                companyName={companyName}
                busy={busy}
                onSave={(state) => void saveDraft(state)}
                onPublish={(state) => void publish(state)}
                onDiscard={() => void discard()}
              />
            ) : published ? (
              <Card className="space-y-3 p-5 text-xs">
                <p className="text-muted-foreground">
                  Version {published.version}, added to every new quotation.
                  Only an administrator can change it.
                </p>
                <TermsPreview
                  content={contentOf(published)}
                  companyName={companyName}
                />
              </Card>
            ) : (
              <Card className="p-8 text-center text-sm text-muted-foreground">
                This company has no published general terms yet.
              </Card>
            )}
          </div>

          <Card className="h-fit space-y-3 p-4 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <History className="h-4 w-4 text-muted-foreground" />
              Versions
            </h2>
            {versions.length === 0 ? (
              <p className="text-muted-foreground">No versions yet.</p>
            ) : (
              <ol className="space-y-2">
                {versions.map((v) => (
                  <li
                    key={v.id}
                    className="rounded-lg border border-border/70 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Version {v.version}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLE[v.status]}`}
                      >
                        {v.status}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {v.status === "draft"
                        ? `Edited ${formatWhen(v.updated_at)} by ${nameOf(v.updated_by)}`
                        : `Published ${formatWhen(v.published_at)} by ${nameOf(v.published_by)}`}
                    </p>
                    {v.change_note && (
                      <p className="mt-0.5 italic text-muted-foreground">
                        {v.change_note}
                      </p>
                    )}
                    <div className="mt-1.5 flex gap-1">
                      {v.status === "draft" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => setViewing(null)}
                        >
                          <PencilLine className="h-3 w-3" />
                          Edit
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => setViewing(v)}
                          aria-label={`View version ${v.version}`}
                        >
                          <Eye className="h-3 w-3" />
                          View
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};

export default QuotationTermsPage;
