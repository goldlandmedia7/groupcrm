import { useId, useState } from "react";
import {
  ChevronDown,
  Clock,
  ExternalLink,
  FileCheck,
  Phone,
  Star,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CATEGORY_META, COMPANY_META } from "./portalMeta";
import type { AuthorityPortal } from "./types";

interface PortalCardProps {
  portal: AuthorityPortal;
  isFavorite: boolean;
  onToggleFavorite: (portalId: string) => void;
}

/** "800 900" -> "tel:800900"; null when the text holds no dialable number. */
const telHref = (hotline: string): string | null => {
  const match = hotline.match(/\+?[\d\s()-]{3,}/);
  const digits = match ? match[0].replace(/[^\d+]/g, "") : "";
  return digits.replace("+", "").length >= 3 ? `tel:${digits}` : null;
};

export const PortalCard = ({
  portal,
  isFavorite,
  onToggleFavorite,
}: PortalCardProps) => {
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);
  const checklistId = useId();
  const category = CATEGORY_META[portal.category];
  const CategoryIcon = category.icon;
  const hasChecklist =
    portal.required_documents.length > 0 ||
    portal.submission_guidelines.length > 0;
  const hotlineHref = portal.contact_hotline
    ? telHref(portal.contact_hotline)
    : null;

  return (
    <Card size="sm" className="gap-0 py-0">
      <div className="flex items-start gap-3 p-4">
        <div
          aria-hidden="true"
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg",
            category.tileClass,
          )}
        >
          <CategoryIcon className="size-5" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold leading-snug text-foreground">
            {portal.name}
          </h3>
          <p className="text-xs text-muted-foreground">
            {portal.acronym && (
              <span className="font-medium text-foreground/80">
                {portal.acronym}
              </span>
            )}
            {portal.acronym && " · "}
            {category.label}
          </p>
        </div>

        <button
          type="button"
          aria-pressed={isFavorite}
          aria-label={`${isFavorite ? "Unpin" : "Pin"} ${portal.name}`}
          title={isFavorite ? "Unpin" : "Pin to top"}
          onClick={() => onToggleFavorite(portal.id)}
          className={cn(
            "-me-1.5 -mt-1.5 flex size-10 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-muted sm:size-8",
            isFavorite
              ? "text-amber-500"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Star className={cn("size-4", isFavorite && "fill-current")} />
        </button>
      </div>

      <div className="flex-1 space-y-3 px-4 pb-4">
        {portal.description && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {portal.description}
          </p>
        )}

        {portal.operating_companies.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="Companies">
            {portal.operating_companies.map((company) => (
              <li
                key={company}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium",
                  COMPANY_META[company].badgeClass,
                )}
              >
                {COMPANY_META[company].label}
              </li>
            ))}
          </ul>
        )}

        {(portal.contact_hotline || portal.working_hours) && (
          <dl className="space-y-1.5 text-xs text-muted-foreground">
            {portal.contact_hotline && (
              <div className="flex items-center gap-2">
                <dt className="sr-only">Hotline</dt>
                <Phone aria-hidden="true" className="size-3.5 shrink-0" />
                <dd className="min-w-0">
                  {hotlineHref ? (
                    <a
                      href={hotlineHref}
                      className="text-foreground underline-offset-2 hover:underline max-md:inline-block max-md:py-1.5"
                    >
                      {portal.contact_hotline}
                    </a>
                  ) : (
                    portal.contact_hotline
                  )}
                </dd>
              </div>
            )}
            {portal.working_hours && (
              <div className="flex items-center gap-2">
                <dt className="sr-only">Working hours</dt>
                <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                <dd className="min-w-0">{portal.working_hours}</dd>
              </div>
            )}
          </dl>
        )}

        {isChecklistOpen && hasChecklist && (
          <div
            id={checklistId}
            className="space-y-3 rounded-lg bg-muted/50 p-3 text-xs"
          >
            {portal.required_documents.length > 0 && (
              <ChecklistSection
                title="Required documents"
                items={portal.required_documents}
              />
            )}
            {portal.submission_guidelines.length > 0 && (
              <ChecklistSection
                title="Submission guidelines"
                items={portal.submission_guidelines}
              />
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {hasChecklist && (
          <button
            type="button"
            aria-expanded={isChecklistOpen}
            aria-controls={checklistId}
            onClick={() => setIsChecklistOpen((open) => !open)}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-ms-2 h-10 gap-1.5 text-xs text-muted-foreground sm:h-8",
            )}
          >
            <FileCheck aria-hidden="true" className="size-3.5" />
            Submission checklist
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform",
                isChecklistOpen && "rotate-180",
              )}
            />
          </button>
        )}
        <a
          href={portal.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ size: "sm" }),
            "ms-auto h-10 gap-1.5 text-xs no-underline sm:h-8",
          )}
        >
          {portal.category === "workspace" ? "Open" : "Open portal"}
          <span className="sr-only"> {portal.name} (opens in a new tab)</span>
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
    </Card>
  );
};

const ChecklistSection = ({
  title,
  items,
}: {
  title: string;
  items: string[];
}) => (
  <div className="space-y-1">
    <h4 className="font-semibold text-foreground">{title}</h4>
    <ul className="list-disc space-y-1 ps-4 text-muted-foreground">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  </div>
);
