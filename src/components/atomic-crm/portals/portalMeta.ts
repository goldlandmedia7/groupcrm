import {
  Building2,
  Landmark,
  Mail,
  ShieldAlert,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { OperatingCompany, PortalCategory } from "./types";

interface CategoryMeta {
  label: string;
  icon: LucideIcon;
  /** Tinted tile behind the category icon on a card. */
  tileClass: string;
}

/** Order used by the filter chips and the add-portal form. */
export const PORTAL_CATEGORIES: PortalCategory[] = [
  "municipalities",
  "civil_defence",
  "utilities",
  "developers",
  "workspace",
];

export const CATEGORY_META: Record<PortalCategory, CategoryMeta> = {
  municipalities: {
    label: "Municipalities",
    icon: Landmark,
    tileClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  civil_defence: {
    label: "Civil Defence",
    icon: ShieldAlert,
    tileClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  utilities: {
    label: "Utilities",
    icon: Zap,
    tileClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  developers: {
    label: "Master developers",
    icon: Building2,
    tileClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  workspace: {
    label: "Email & workspace",
    icon: Mail,
    tileClass: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
};

export const OPERATING_COMPANIES: OperatingCompany[] = [
  "goldland",
  "abbadi",
  "casavera",
];

/** Same colours as the company badges on the Projects list. */
export const COMPANY_META: Record<
  OperatingCompany,
  { label: string; badgeClass: string }
> = {
  goldland: {
    label: "Goldland",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  abbadi: {
    label: "Abbadi Tech",
    badgeClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  },
  casavera: {
    label: "Casavera",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
};

export const isOperatingCompany = (value: string): value is OperatingCompany =>
  (OPERATING_COMPANIES as string[]).includes(value);
