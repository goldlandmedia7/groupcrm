import goldlandPage from "./assets/goldland-letterhead.png";
import goldlandHeader from "./assets/goldland-letterhead-header.png";
import goldlandFooter from "./assets/goldland-letterhead-footer.png";
import goldlandStamp from "./assets/goldland-stamp.png";

/** An operating company's printed stationery. */
export interface Letterhead {
  legalName: string;
  /** Full A4 page, printed behind every page of the document. */
  page: string;
  /** Top and bottom bands of the page, for the on-screen preview. */
  header: string;
  footer: string;
  /** Company stamp with the authorised signature. */
  stamp: string;
  /** Brand colours taken from the letterhead. */
  ink: string;
  accent: string;
}

const GOLDLAND: Letterhead = {
  legalName: "Goldland Contracting L.L.C",
  page: goldlandPage,
  header: goldlandHeader,
  footer: goldlandFooter,
  stamp: goldlandStamp,
  ink: "#24274d",
  accent: "#f17100",
};

/**
 * The letterhead of an operating company, or null when it has none yet
 * (Abbadi Tech and Casavera print a plain header until theirs is supplied).
 */
export const letterheadFor = (
  operatingCompany: string | null | undefined,
): Letterhead | null => (operatingCompany === "goldland" ? GOLDLAND : null);
