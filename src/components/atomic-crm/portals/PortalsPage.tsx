import { useMemo, useState } from "react";
import { ExternalLink, Globe, Lock, Mail, Plus, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useActiveTenant } from "@/hooks/useTenant";
import { INITIAL_AUTHORITY_PORTALS, ZOHO_MAIL_URL } from "./portalData";
import { AddPortalModal } from "./AddPortalModal";
import { PortalCard } from "./PortalCard";
import {
  CATEGORY_META,
  COMPANY_META,
  isOperatingCompany,
  OPERATING_COMPANIES,
  PORTAL_CATEGORIES,
} from "./portalMeta";
import {
  loadCustomPortals,
  loadFavorites,
  saveCustomPortals,
  saveFavorites,
} from "./portalStorage";
import type {
  AuthorityCategory,
  AuthorityPortal,
  OperatingCompany,
} from "./types";

type CompanyFilter = "all" | OperatingCompany;

const chipClass = (isSelected: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer sm:h-8",
    isSelected
      ? "bg-primary text-primary-foreground border-primary"
      : "bg-card border-border text-muted-foreground hover:text-foreground",
  );

const matchesSearch = (portal: AuthorityPortal, query: string) => {
  if (!query) return true;
  return [portal.name, portal.acronym, portal.description].some((text) =>
    text.toLowerCase().includes(query),
  );
};

export const PortalsPage = () => {
  const { activeTenantId } = useActiveTenant();
  const [customPortals, setCustomPortals] = useState(loadCustomPortals);
  const [favorites, setFavorites] = useState(loadFavorites);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] =
    useState<AuthorityCategory>("all");
  const [companyFilter, setCompanyFilter] = useState<CompanyFilter>(
    isOperatingCompany(activeTenantId) ? activeTenantId : "all",
  );
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const portals = useMemo(
    () => [...customPortals, ...INITIAL_AUTHORITY_PORTALS],
    [customPortals],
  );

  const handleToggleFavorite = (portalId: string) => {
    const next = favorites.includes(portalId)
      ? favorites.filter((id) => id !== portalId)
      : [...favorites, portalId];
    setFavorites(next);
    saveFavorites(next);
  };

  const handleAddPortal = (portal: AuthorityPortal) => {
    const next = [portal, ...customPortals];
    setCustomPortals(next);
    saveCustomPortals(next);
  };

  // Company first, so the chip counts describe what the chips will show.
  const companyPortals = useMemo(
    () =>
      companyFilter === "all"
        ? portals
        : portals.filter((portal) =>
            portal.operating_companies.includes(companyFilter),
          ),
    [portals, companyFilter],
  );

  const visiblePortals = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return companyPortals
      .filter(
        (portal) =>
          (categoryFilter === "all" || portal.category === categoryFilter) &&
          matchesSearch(portal, query),
      )
      .sort((a, b) => {
        const pinnedOrder =
          Number(favorites.includes(b.id)) - Number(favorites.includes(a.id));
        return pinnedOrder || a.name.localeCompare(b.name);
      });
  }, [companyPortals, categoryFilter, searchQuery, favorites]);

  const countFor = (category: AuthorityCategory) =>
    category === "all"
      ? companyPortals.length
      : companyPortals.filter((portal) => portal.category === category).length;

  const hasFilters =
    searchQuery.trim() !== "" ||
    categoryFilter !== "all" ||
    companyFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setCategoryFilter("all");
    setCompanyFilter("all");
  };

  return (
    <div className="w-full space-y-5 pb-16">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">
            Authority portals
          </h1>
          <p className="text-sm text-muted-foreground">
            Permits, civil defence, utilities and master developer portals, plus
            company email.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:flex sm:items-center">
          <a
            href={ZOHO_MAIL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-10 gap-1.5 text-xs no-underline sm:h-9",
            )}
          >
            <Mail aria-hidden="true" className="size-3.5" />
            Open company email
            <ExternalLink aria-hidden="true" className="size-3.5" />
          </a>
          <Button
            size="sm"
            onClick={() => setIsAddModalOpen(true)}
            className="h-10 gap-1.5 text-xs sm:h-9"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Add portal
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              aria-label="Search portals"
              placeholder="Search by authority, acronym or service"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background ps-8 pe-3 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring sm:h-9 sm:text-xs"
            />
          </div>
          <select
            aria-label="Filter by company"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value as CompanyFilter)}
            className="h-10 rounded-md border border-input bg-background px-3 text-base focus:outline-none focus:ring-1 focus:ring-ring sm:h-9 sm:text-xs"
          >
            <option value="all">All companies</option>
            {OPERATING_COMPANIES.map((company) => (
              <option key={company} value={company}>
                {COMPANY_META[company].label}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filter by category"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === "all"}
            onClick={() => setCategoryFilter("all")}
            className={chipClass(categoryFilter === "all")}
          >
            All portals <span className="opacity-75">({countFor("all")})</span>
          </button>
          {PORTAL_CATEGORIES.map((category) => {
            const isSelected = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setCategoryFilter(isSelected ? "all" : category)}
                className={chipClass(isSelected)}
              >
                {CATEGORY_META[category].label}{" "}
                <span className="opacity-75">({countFor(category)})</span>
              </button>
            );
          })}
        </div>

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Sign in on the official portal with UAE Pass or your consultant
            account. The CRM never stores portal passwords or UAE Pass PINs.
          </span>
        </p>
      </div>

      {visiblePortals.length === 0 ? (
        <Card className="items-center p-10 text-center">
          <Globe
            aria-hidden="true"
            className="size-10 text-muted-foreground opacity-50"
          />
          <div>
            <h2 className="text-base font-semibold">No portals found</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Try another search, or add the portal your team uses.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {hasFilters && (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
            <Button size="sm" onClick={() => setIsAddModalOpen(true)}>
              <Plus aria-hidden="true" className="size-3.5" />
              Add portal
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visiblePortals.map((portal) => (
            <PortalCard
              key={portal.id}
              portal={portal}
              isFavorite={favorites.includes(portal.id)}
              onToggleFavorite={handleToggleFavorite}
            />
          ))}
        </div>
      )}

      <AddPortalModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdd={handleAddPortal}
        defaultCompany={companyFilter === "all" ? "goldland" : companyFilter}
      />
    </div>
  );
};
