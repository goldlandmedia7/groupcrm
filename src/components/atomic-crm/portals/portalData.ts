import type { AuthorityPortal } from "./types";

/**
 * Company mailbox. The group's domain moved from Outlook to Zoho Mail; its MX
 * records point at mx.zoho.com (Zoho's US data centre), so this is the sign-in
 * address. Sign-in happens on Zoho itself: the CRM never sees the password.
 */
export const ZOHO_MAIL_URL = "https://mail.zoho.com/";

export const INITIAL_AUTHORITY_PORTALS: AuthorityPortal[] = [
  {
    id: "zoho_mail",
    name: "Zoho Mail (Company Email)",
    acronym: "Mail",
    category: "workspace",
    url: ZOHO_MAIL_URL,
    description:
      "Company email. Opens Zoho Mail in a new tab; sign in with your work email address and Zoho password. Outlook is no longer used for company mail.",
    operating_companies: ["goldland", "abbadi", "casavera"],
    submission_guidelines: [],
    required_documents: [],
  },
  {
    id: "dm",
    name: "Dubai Municipality Building & Permits Portal",
    acronym: "DM",
    category: "municipalities",
    url: "https://www.dm.gov.ae/",
    description:
      "Official portal for building permits, architectural/structural drawing approvals, zoning affection plans, and site completion inspection bookings across Dubai mainland.",
    operating_companies: ["goldland", "abbadi", "casavera"],
    submission_guidelines: [
      "AutoCAD / BIM drawings must comply with Dubai Building Code (DBC) and Dubai BIM standards.",
      "Title deed and valid Affection Plan (Krooki) must be under 6 months old.",
      "Consultant appointment and Contractor appointment letters must be digitally signed via UAE Pass.",
    ],
    required_documents: [
      "Valid Affection Plan (Krooki)",
      "Title Deed / Lease Agreement",
      "Architectural & Structural Drawings (DWG & PDF)",
      "Soil Investigation Report (for additions & new builds)",
      "Contractor & Consultant Trade License copies",
    ],
    contact_hotline: "800 900 (24/7 Dubai Municipality Contact Center)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM | Fri: 07:30 AM – 12:00 PM",
  },
  {
    id: "dcd",
    name: "Dubai Civil Defence Fire Safety Portal",
    acronym: "DCD",
    category: "civil_defence",
    url: "https://www.dcd.gov.ae/",
    description:
      "Approval of fire fighting, fire alarm, smoke ventilation, emergency exit layouts, and issuance of Civil Defence Building Completion Certificate.",
    operating_companies: ["goldland", "abbadi", "casavera"],
    submission_guidelines: [
      "All life safety drawings must clearly show emergency egress routes, travel distances, and rated doors.",
      "Fire alarm and sprinkler hydraulic calculations must be submitted alongside layout plans.",
      "Ensure all specified materials have valid DCD approved certificates of conformity.",
    ],
    required_documents: [
      "Approved DM / Free Zone architectural layout",
      "Life Safety & Fire Protection Drawings",
      "Fire Hydraulic Calculations & Single Line Schematics",
      "Approved Fire Contractor Appointment Letter",
    ],
    contact_hotline: "997 (Emergency) | 04 705 2000 (Customer Happiness)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM | Fri: 07:30 AM – 12:00 PM",
  },
  {
    id: "dewa",
    name: "Dubai Electricity and Water Authority e-Services",
    acronym: "DEWA",
    category: "utilities",
    url: "https://www.dewa.gov.ae/",
    description:
      "Single Line Diagram (SLD) approval, substation design sanction, electricity and water permanent connections, temporary construction supply, and meter energization.",
    operating_companies: ["abbadi", "goldland"],
    submission_guidelines: [
      "Connected load calculation must match the architectural space usage and diversity factor.",
      "Substation room dimensions and ventilation must follow DEWA Substation Guidelines v7.",
      "Single Line Diagrams (SLD) must be prepared by a DEWA certified electrical engineer.",
    ],
    required_documents: [
      "DEWA Customer Account / Premise Number",
      "Connected Load & Maximum Demand Schedule",
      "Single Line Diagrams (SLD) and Cable Schedule",
      "Affection Plan and Architectural Layout",
    ],
    contact_hotline: "04 601 9999 (Customer Care Center)",
    working_hours: "Mon – Fri: 24/7 Online Submissions",
  },
  {
    id: "dda",
    name: "Dubai Development Authority (DDA - TECOM)",
    acronym: "DDA",
    category: "municipalities",
    url: "https://dda.gov.ae/",
    description:
      "Planning, zoning, and building permits for freezone clusters including Dubai Internet City, Media City, Studio City, Science Park, and Production City.",
    operating_companies: ["goldland", "casavera", "abbadi"],
    submission_guidelines: [
      "Zoning compliance check must precede detailed architectural submissions.",
      "Fit-out permits in commercial towers require building management NOC prior to DDA filing.",
      "All submissions require electronic UAE Pass corporate sign-off.",
    ],
    required_documents: [
      "Building Management NOC",
      "Detailed Fit-out Architectural Drawings",
      "MEP Schematics & Load Alteration Schedules",
      "Trade License & Tenancy Contract",
    ],
    contact_hotline: "800 4 332 (DDA Call Center)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM | Fri: 07:30 AM – 12:00 PM",
  },
  {
    id: "trakhees",
    name: "Trakhees (PCFC - Ports, Customs & Free Zone)",
    acronym: "Trakhees",
    category: "municipalities",
    url: "https://www.trakhees.ae/",
    description:
      "Commercial and residential building permits, civil inspection, and fit-out NOCs across Palm Jumeirah, JAFZA, International City, and Jumeirah Golf Estates.",
    operating_companies: ["goldland", "casavera", "abbadi"],
    submission_guidelines: [
      "Environmental, Health and Safety (EHS) risk assessment required for all fit-out works.",
      "Modification submissions on Palm Jumeirah require master developer Nakheel preliminary NOC.",
      "Structural alteration requires third-party peer review report.",
    ],
    required_documents: [
      "EHS Permit Application & Risk Assessment",
      "Detailed Architectural, Structural & MEP drawings",
      "Nakheel / Master Developer NOC",
      "Contractor CAR (Contractor All Risk) Insurance Policy",
    ],
    contact_hotline: "04 444 8000 (Trakhees Customer Happiness)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM | Fri: 07:30 AM – 12:00 PM",
  },
  {
    id: "nakheel",
    name: "Nakheel Master Developer Customer & Online NOC Portal",
    acronym: "Nakheel",
    category: "developers",
    url: "https://www.nakheel.com/",
    description:
      "Preliminary developer NOCs and alteration approvals for villas and apartments across Palm Jumeirah, Jumeirah Islands, JVC, JVT, and Al Furjan.",
    operating_companies: ["goldland", "casavera"],
    submission_guidelines: [
      "Villa extensions must not exceed maximum permissible GFA and plot boundary setback rules.",
      "Security deposit and service charge clearance required before NOC issuance.",
      "Swimming pool and landscape additions require separate developer environmental review.",
    ],
    required_documents: [
      "Title Deed and Owner Passport/Emirates ID",
      "Service Charge Clearance Certificate",
      "Concept Design Elevations & 3D Renderings",
      "Contractor Security Deposit Guarantee",
    ],
    contact_hotline: "800 NAKHEEL (800 625 4335)",
    working_hours: "Mon – Sat: 08:00 AM – 06:00 PM",
  },
  {
    id: "concordia",
    name: "Concordia DMCC Integrated Community Services (JLT)",
    acronym: "Concordia",
    category: "developers",
    url: "https://www.concordiadubai.com/",
    description:
      "Fit-out permits, hot work permits, service elevator booking, and site security access passes across all commercial and residential towers in Jumeirah Lakes Towers (JLT).",
    operating_companies: ["casavera", "abbadi"],
    submission_guidelines: [
      "Hot work permits (welding, cutting, brazing) must be applied 48 hours prior to execution.",
      "Working hours in occupied commercial towers strictly enforced (no noisy works during office hours).",
      "Debris removal and skip bin placement requires designated loading bay pass.",
    ],
    required_documents: [
      "DMCC Fit-out Approval",
      "DCD approved drawings",
      "Contractor Security Deposit & Insurance",
      "Third-party worker compensation insurance schedule",
    ],
    contact_hotline: "04 368 8883 (Customer Operations)",
    working_hours: "Sun – Thu: 08:00 AM – 05:00 PM",
  },
  {
    id: "dubai_south",
    name: "Dubai South (DWC) Authority Portal",
    acronym: "Dubai South",
    category: "municipalities",
    url: "https://www.dubaisouth.ae/",
    description:
      "Zoning permits, building permits, warehouse industrial fit-out, and logistics approvals across Dubai South Aerospace and Logistics corridors.",
    operating_companies: ["goldland", "abbadi"],
    submission_guidelines: [
      "High-bay warehouse structural racking requires dedicated seismic and floor load certifications.",
      "Aviation height restriction NOC must be obtained prior to crane erection.",
    ],
    required_documents: [
      "Dubai South Plot Lease Agreement",
      "Industrial Architectural & MEP Drawings",
      "Aviation Height Clearance NOC",
    ],
    contact_hotline: "800 SOUTH (800 76884)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM",
  },
  {
    id: "emaar",
    name: "Emaar Properties Developer Alteration Portal",
    acronym: "Emaar",
    category: "developers",
    url: "https://www.emaar.com/",
    description:
      "Alteration NOCs, interior fit-out permits, and contractor gate passes for villas and high-rise apartments in Downtown Dubai, Dubai Hills Estate, Arabian Ranches, and Creek Harbour.",
    operating_companies: ["casavera", "goldland"],
    submission_guidelines: [
      "Interior modifications must not breach tower MEP vertical risers or shared acoustic slabs.",
      "Villa landscape and pergolas must align with community architectural guidelines.",
    ],
    required_documents: [
      "Title Deed and Community Dues Clearance",
      "3D Visualizations & Floor Plan Revisions",
      "Emaar Contractor Undertaking Letter",
    ],
    contact_hotline: "800 EMAAR (800 36227)",
    working_hours: "Mon – Sat: 08:00 AM – 06:00 PM",
  },
  {
    id: "empower",
    name: "Empower (Emirates Central Cooling Systems Corporation)",
    acronym: "Empower",
    category: "utilities",
    url: "https://www.empower.ae/",
    description:
      "District cooling connection approvals, energy transfer station (ETS) design approvals, delta T optimization, and consumption clearance certificates.",
    operating_companies: ["abbadi"],
    submission_guidelines: [
      "Chilled water piping schematics and pressure rating must conform to Empower technical specifications.",
      "BTU meters must be Empower-approved models with remote M-Bus telecommunications.",
    ],
    required_documents: [
      "HVAC Chilled Water Scheme & Load Schedule",
      "ETS Room Design & Isometric Piping Diagrams",
      "Empower Account Number & NOC Application",
    ],
    contact_hotline: "04 375 5555 (Customer Care)",
    working_hours: "Mon – Thu: 07:30 AM – 03:30 PM",
  },
];
