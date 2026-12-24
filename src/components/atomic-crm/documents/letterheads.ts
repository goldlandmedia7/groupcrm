import goldlandPage from "./assets/goldland-letterhead.png";
import goldlandHeader from "./assets/goldland-letterhead-header.png";
import goldlandFooter from "./assets/goldland-letterhead-footer.png";
import goldlandStamp from "./assets/goldland-stamp.png";
import abbadiPage from "./assets/abbadi-letterhead.png";
import abbadiHeader from "./assets/abbadi-letterhead-header.png";
import abbadiFooter from "./assets/abbadi-letterhead-footer.png";
import abbadiStamp from "./assets/abbadi-stamp.png";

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
  /** Printed height of the stamp, in pixels (default 76). */
  stampHeight?: number;
  /** Brand colours taken from the letterhead. */
  ink: string;
  accent: string;
  /** Printed space kept clear of the letterhead's header and footer bands. */
  marginTop: string;
  marginBottom: string;
}

const GOLDLAND: Letterhead = {
  legalName: "Goldland Contracting L.L.C",
  page: goldlandPage,
  header: goldlandHeader,
  footer: goldlandFooter,
  stamp: goldlandStamp,
  ink: "#24274d",
  accent: "#f17100",
  marginTop: "53mm",
  marginBottom: "28mm",
};

const ABBADI: Letterhead = {
  legalName: "Abbadi Tech Technical Services L.L.C",
  page: abbadiPage,
  header: abbadiHeader,
  footer: abbadiFooter,
  stamp: abbadiStamp,
  stampHeight: 96,
  ink: "#33405a",
  accent: "#1d5fae",
  marginTop: "46mm",
  marginBottom: "26mm",
};

const LETTERHEADS: Record<string, Letterhead> = {
  goldland: GOLDLAND,
  abbadi: ABBADI,
};

/**
 * The letterhead of an operating company, or null when it has none yet
 * (Casavera prints a plain header until its letterhead is supplied).
 */
export const letterheadFor = (
  operatingCompany: string | null | undefined,
): Letterhead | null =>
  (operatingCompany && LETTERHEADS[operatingCompany]) || null;
