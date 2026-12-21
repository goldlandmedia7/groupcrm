export type PortalCategory =
  "municipalities" | "civil_defence" | "utilities" | "developers" | "workspace";

export type AuthorityCategory = "all" | PortalCategory;

export interface AuthorityPortal {
  id: string;
  name: string;
  acronym: string;
  category: PortalCategory;
  url: string;
  description: string;
  operating_companies: Array<"goldland" | "abbadi" | "casavera">;
  submission_guidelines: string[];
  required_documents: string[];
  contact_hotline?: string;
  working_hours?: string;
  is_favorite?: boolean;
}
