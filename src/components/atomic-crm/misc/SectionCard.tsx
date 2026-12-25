import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface SectionCardProps {
  /** Anchor for in-page navigation (Settings' side menu). */
  id?: string;
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  /** Shown at the right of the heading, e.g. an Edit button. */
  action?: ReactNode;
  /** Position on the page: cards rise in one after another. */
  index?: number;
  className?: string;
  children?: ReactNode;
}

/**
 * The card every settings-style page is built from: an icon, a title, one
 * line on what it is for, then its content. Keeps Settings, Profile and
 * forms looking the same.
 */
export function SectionCard({
  id,
  icon: Icon,
  title,
  description,
  action,
  index = 0,
  className,
  children,
}: SectionCardProps) {
  return (
    <Card
      id={id}
      className={cn("ui-rise scroll-mt-24", className)}
      style={{ "--i": index } as CSSProperties}
    >
      <CardContent className="space-y-5">
        <header className="flex items-start gap-3">
          {Icon && (
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15"
            >
              <Icon className="size-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
        {children && <div className="space-y-4">{children}</div>}
      </CardContent>
    </Card>
  );
}

/** A heading inside a SectionCard. */
export function SectionSubtitle({ children }: { children: ReactNode }) {
  return <h3 className="text-sm font-semibold text-foreground">{children}</h3>;
}
