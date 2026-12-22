import { optionalUrl } from "../misc/validation/fields";
import { isOperatingCompany, PORTAL_CATEGORIES } from "./portalMeta";
import type { AuthorityPortal, PortalCategory } from "./types";

export const CUSTOM_PORTALS_STORAGE_KEY = "groupcrm-custom-portals";
export const FAVORITES_STORAGE_KEY = "groupcrm-portal-favorites";
export const DEFAULT_FAVORITES = ["dm", "dewa", "dcd"];

const readJson = (key: string): unknown => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode): the change stays for this visit.
  }
};

const isText = (value: unknown): value is string => typeof value === "string";

const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(isText) : [];

/**
 * Stored data is untrusted (older versions, manual edits): keep only entries
 * with a name and a web link, and fill in the lists a card expects.
 */
const toPortal = (value: unknown): AuthorityPortal | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const url = isText(raw.url) ? raw.url.trim() : "";
  if (!isText(raw.id) || !isText(raw.name) || !raw.name.trim()) return null;
  if (url === "" || !optionalUrl.safeParse(url).success) return null;
  const category = PORTAL_CATEGORIES.includes(raw.category as PortalCategory)
    ? (raw.category as PortalCategory)
    : "municipalities";
  const companies = textList(raw.operating_companies).filter(
    isOperatingCompany,
  );
  return {
    id: raw.id,
    name: raw.name.trim(),
    acronym: isText(raw.acronym) ? raw.acronym : "",
    category,
    url,
    description: isText(raw.description) ? raw.description : "",
    operating_companies: companies,
    submission_guidelines: textList(raw.submission_guidelines),
    required_documents: textList(raw.required_documents),
    contact_hotline: isText(raw.contact_hotline)
      ? raw.contact_hotline
      : undefined,
    working_hours: isText(raw.working_hours) ? raw.working_hours : undefined,
  };
};

export const loadCustomPortals = (): AuthorityPortal[] => {
  const saved = readJson(CUSTOM_PORTALS_STORAGE_KEY);
  if (!Array.isArray(saved)) return [];
  return saved
    .map(toPortal)
    .filter((portal): portal is AuthorityPortal => portal !== null);
};

export const saveCustomPortals = (portals: AuthorityPortal[]): void =>
  writeJson(CUSTOM_PORTALS_STORAGE_KEY, portals);

export const loadFavorites = (): string[] => {
  const saved = readJson(FAVORITES_STORAGE_KEY);
  return Array.isArray(saved) ? saved.filter(isText) : DEFAULT_FAVORITES;
};

export const saveFavorites = (favorites: string[]): void =>
  writeJson(FAVORITES_STORAGE_KEY, favorites);
