import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { HardDrive, Loader2 } from "lucide-react";
import { useActiveTenant } from "@/hooks/useTenant";
import { cn } from "@/lib/utils";
import { getSupabaseClient } from "../providers/supabase/supabase";
import { errorMessage } from "../misc/validation/formErrors";
import { FilesUnavailable } from "./FilesUnavailable";
import { isFilesBackendAvailable } from "./filesApi";
import { FileBrowser } from "./FileBrowser";

interface DriveCompany {
  tenantId: number;
  name: string;
}

/** The companies whose Company Drive the signed-in user may open. */
async function loadDriveCompanies(
  companies: readonly DriveCompany[],
): Promise<DriveCompany[]> {
  const client = getSupabaseClient();
  const results = await Promise.all(
    companies.map(async (company) => {
      const { data, error } = await client.rpc("crm_files_can", {
        _tenant_id: company.tenantId,
        _project_id: null,
        _write: false,
      });
      if (error) throw new Error(error.message);
      return data === true ? company : null;
    }),
  );
  return results.filter((company): company is DriveCompany => company !== null);
}

/** Each company's shared documents: policies, templates, licences, HR forms. */
export function CompanyDrivePage() {
  if (!isFilesBackendAvailable()) {
    return (
      <DriveFrame>
        <FilesUnavailable />
      </DriveFrame>
    );
  }
  return <CompanyDrive />;
}

function CompanyDrive() {
  const { tenants, tenant } = useActiveTenant();
  const companies: DriveCompany[] = tenants.flatMap((item) =>
    item.tenant_id == null
      ? []
      : [{ tenantId: item.tenant_id, name: item.name }],
  );
  const allowed = useQuery({
    queryKey: ["files", "drive-companies", companies.map((c) => c.tenantId)],
    queryFn: () => loadDriveCompanies(companies),
  });
  const [picked, setPicked] = useState<number | null>(null);

  const list = allowed.data ?? [];
  const selected =
    list.find((company) => company.tenantId === picked) ??
    list.find((company) => company.tenantId === tenant?.tenant_id) ??
    list[0];

  return (
    <DriveFrame>
      {allowed.isPending ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : allowed.error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          {errorMessage(
            allowed.error,
            "The Company Drive could not be loaded.",
          )}
        </p>
      ) : !selected ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          You do not have access to a Company Drive. Ask an administrator.
        </p>
      ) : (
        <div className="space-y-4">
          {list.length > 1 && (
            <div
              role="tablist"
              aria-label="Company"
              className="inline-flex flex-wrap gap-1 rounded-xl border border-border/60 bg-muted/30 p-1"
            >
              {list.map((company) => (
                <button
                  key={company.tenantId}
                  type="button"
                  role="tab"
                  aria-selected={company.tenantId === selected.tenantId}
                  onClick={() => setPicked(company.tenantId)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    company.tenantId === selected.tenantId
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {company.name}
                </button>
              ))}
            </div>
          )}
          <FileBrowser
            key={selected.tenantId}
            scope={{ tenantId: selected.tenantId, projectId: null }}
            rootLabel="Company Drive"
          />
        </div>
      )}
    </DriveFrame>
  );
}

function DriveFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-16">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
          <HardDrive className="size-5" />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            Company Drive
          </h1>
          <p className="text-sm text-muted-foreground">
            Shared company documents: policies, templates, licences and forms.
          </p>
        </div>
      </div>
      {children}
    </div>
  );
}
