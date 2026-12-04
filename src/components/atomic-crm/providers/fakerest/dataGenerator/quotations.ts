import type { Db } from "./types";
import type { Quotation } from "../../../types";

export const generateQuotations = (_db: Db): Quotation[] => {
  const quotations: Quotation[] = [
    // 1. Goldland Contracting LLC - Dubai Mall Fashion Avenue
    {
      id: 1,
      quote_number: "GL-QT-2026-081",
      tenant_id: 1,
      operating_company: "goldland",
      company_name: "Goldland Contracting LLC",
      trn_number: "100234567800003",
      client_name: "Christian Dior Boutiques UAE",
      client_company: "LVMH Fashion Middle East",
      client_phone: "+971 50 123 4567",
      client_email: "retail.ops@dior.ae",
      project_id: 1,
      project_name:
        "Retail Flagship Fit-out Permit - Dubai Mall Fashion Avenue",
      issue_date: "2026-08-25",
      valid_until: "2026-09-25",
      currency: "AED",
      status: "approved",
      line_items: [
        {
          id: "item-1",
          description:
            "Dubai Municipality (DM) architectural & structural decor permit submission & NOC clearance",
          unit: "L.S.",
          quantity: 1,
          unit_price: 45000,
          total: 45000,
        },
        {
          id: "item-2",
          description:
            "Dubai Civil Defence (DCD) fire fighting, sprinkler & alarm modification layout approval",
          unit: "L.S.",
          quantity: 1,
          unit_price: 35000,
          total: 35000,
        },
        {
          id: "item-3",
          description:
            "Emaar Retail technical compliance review, security deposit coordination & gate passes",
          unit: "L.S.",
          quantity: 1,
          unit_price: 28000,
          total: 28000,
        },
        {
          id: "item-4",
          description:
            "Promat fire-rated gypsum board partition walls & ceiling acoustic baffling (320 SQM)",
          unit: "SQM",
          quantity: 320,
          unit_price: 225,
          total: 72000,
        },
        {
          id: "item-5",
          description:
            "High-spec architectural cove lighting channels & electrical secondary cabling",
          unit: "L.S.",
          quantity: 1,
          unit_price: 58095,
          total: 58095,
        },
      ],
      subtotal: 238095,
      vat_rate: 0.05,
      vat_amount: 11905,
      total_amount: 250000,
      payment_milestones: [
        {
          id: "ms-1",
          percentage: 10,
          description: "Advance Payment upon Contract Signing & Mobilization",
          amount: 25000,
        },
        {
          id: "ms-2",
          percentage: 30,
          description: "Upon Dubai Municipality (DM) Fit-out Permit Issuance",
          amount: 75000,
        },
        {
          id: "ms-3",
          percentage: 30,
          description: "Upon Ceiling Framing & DCD 1st Fix Inspection Passed",
          amount: 75000,
        },
        {
          id: "ms-4",
          percentage: 30,
          description:
            "Upon Final Joint Authority Inspection & Occupancy Handover",
          amount: 75000,
        },
      ],
      notes:
        "Official governmental authority fees billed at actuals. Subject to Dubai Courts jurisdiction and UAE commercial laws.",
      created_by: 0,
      creator_name: "Navas (Managing Director)",
      created_at: "2026-08-25T10:00:00Z",
      updated_at: "2026-09-01T14:30:00Z",
    },

    // 2. Abbadi Tech Technical Services LLC - Emirates Hills DEWA
    {
      id: 2,
      quote_number: "AT-QT-2026-042",
      tenant_id: 2,
      operating_company: "abbadi",
      company_name: "Abbadi Tech Technical Services LLC",
      trn_number: "100876543200003",
      client_name: "Al Falasi Estates Management",
      client_company: "Al Falasi Group UAE",
      client_phone: "+971 52 889 0012",
      client_email: "estates@alfalasi.ae",
      project_id: 4,
      project_name:
        "DEWA Load Enhancement & Substation Upgrade - Emirates Hills",
      issue_date: "2026-10-02",
      valid_until: "2026-11-02",
      currency: "AED",
      status: "approved",
      line_items: [
        {
          id: "item-11",
          description:
            "DEWA 350kW power sanction engineering calculation & Single Line Diagram (SLD) submission",
          unit: "L.S.",
          quantity: 1,
          unit_price: 32000,
          total: 32000,
        },
        {
          id: "item-12",
          description:
            "Supply & installation of Schneider Electric 800A Main Distribution Board (MDB)",
          unit: "NO",
          quantity: 1,
          unit_price: 68000,
          total: 68000,
        },
        {
          id: "item-13",
          description:
            "Heavy power feeder cable laying (4x300 sq mm XLPE/SWA/PVC) and trenching",
          unit: "RMT",
          quantity: 85,
          unit_price: 520,
          total: 44200,
        },
        {
          id: "item-14",
          description:
            "Substation earth pit construction & copper tape grid installation (tested <1 ohm)",
          unit: "L.S.",
          quantity: 1,
          unit_price: 14000,
          total: 14000,
        },
        {
          id: "item-15",
          description:
            "DEWA site testing, meter energization coordination & compliance certificate",
          unit: "L.S.",
          quantity: 1,
          unit_price: 13228,
          total: 13228,
        },
      ],
      subtotal: 171428,
      vat_rate: 0.05,
      vat_amount: 8572,
      total_amount: 180000,
      payment_milestones: [
        {
          id: "ms-11",
          percentage: 20,
          description: "Mobilization & Material Advance for Switchgear PO",
          amount: 36000,
        },
        {
          id: "ms-12",
          percentage: 30,
          description: "Upon DEWA SLD Sanction Approval & Trenching Clearance",
          amount: 54000,
        },
        {
          id: "ms-13",
          percentage: 30,
          description: "Upon MDB Installation & Cable Termination",
          amount: 54000,
        },
        {
          id: "ms-14",
          percentage: 20,
          description:
            "Upon DEWA Meter Energization & Final Testing Certificate",
          amount: 36000,
        },
      ],
      notes:
        "DEWA capital contribution charges billed directly to customer consumer account. 12-month DLP warranty included.",
      created_by: 3,
      creator_name: "Abrar (Operations Director)",
      created_at: "2026-10-02T11:00:00Z",
      updated_at: "2026-10-10T16:00:00Z",
    },

    // 3. Casavera Interiors LLC - Arabian Ranches III Turnkey Villa
    {
      id: 3,
      quote_number: "CV-QT-2026-095",
      tenant_id: 3,
      operating_company: "casavera",
      company_name: "Casavera Interiors LLC",
      trn_number: "100543219800003",
      client_name: "Dr. Tariq Al Hashimi",
      client_company: "Private Residence",
      client_phone: "+971 54 221 9988",
      client_email: "tariq.hashimi@alhashimigroup.ae",
      project_id: 5,
      project_name: "Turnkey Luxury Villa Renovation - Arabian Ranches III",
      issue_date: "2026-07-20",
      valid_until: "2026-08-20",
      currency: "AED",
      status: "approved",
      line_items: [
        {
          id: "item-21",
          description:
            "Concept design, 3D photorealistic visualization & material sample board curation",
          unit: "L.S.",
          quantity: 1,
          unit_price: 35000,
          total: 35000,
        },
        {
          id: "item-22",
          description:
            "Supply & installation of imported Italian Statuario bookmatched marble flooring",
          unit: "SQM",
          quantity: 180,
          unit_price: 1100,
          total: 198000,
        },
        {
          id: "item-23",
          description:
            "Custom bespoke American walnut joinery for master walk-in wardrobe & vanity suites",
          unit: "L.S.",
          quantity: 1,
          unit_price: 145000,
          total: 145000,
        },
        {
          id: "item-24",
          description:
            "Luxury designer kitchen turnkey fit-out with Dekton porcelain countertops",
          unit: "L.S.",
          quantity: 1,
          unit_price: 92000,
          total: 92000,
        },
        {
          id: "item-25",
          description:
            "Smart home lighting automation (KNX/Lutron) & architectural trimless downlights",
          unit: "L.S.",
          quantity: 1,
          unit_price: 53810,
          total: 53810,
        },
      ],
      subtotal: 523810,
      vat_rate: 0.05,
      vat_amount: 26190,
      total_amount: 550000,
      payment_milestones: [
        {
          id: "ms-21",
          percentage: 10,
          description: "Design Brief & Contract Signing Advance",
          amount: 55000,
        },
        {
          id: "ms-22",
          percentage: 30,
          description: "Upon 3D Approval & Italian Marble Order Placement",
          amount: 165000,
        },
        {
          id: "ms-23",
          percentage: 30,
          description: "Upon Marble Laying & Workshop Joinery Delivery",
          amount: 165000,
        },
        {
          id: "ms-24",
          percentage: 30,
          description: "Upon Final Snagging Clearance & Key Handover",
          amount: 165000,
        },
      ],
      notes:
        "Includes all custom carpentry, concealed LED track lighting and sanitary ware installation.",
      created_by: 5,
      creator_name: "Asma (Lead Interior Designer)",
      created_at: "2026-07-20T09:30:00Z",
      updated_at: "2026-08-01T15:00:00Z",
    },

    // 4. Casavera Interiors LLC - Downtown Penthouse Staging
    {
      id: 4,
      quote_number: "CV-QT-2026-104",
      tenant_id: 3,
      operating_company: "casavera",
      company_name: "Casavera Interiors LLC",
      trn_number: "100543219800003",
      client_name: "Sarah Kensington",
      client_company: "Kensington Real Estate Fund",
      client_phone: "+971 50 776 5432",
      client_email: "s.kensington@kensingtonfund.com",
      project_id: 6,
      project_name: "Luxury Penthouse Interior Staging - Downtown Dubai",
      issue_date: "2026-09-08",
      valid_until: "2026-10-08",
      currency: "AED",
      status: "sent",
      line_items: [
        {
          id: "item-31",
          description:
            "Calacatta Viola marble double-height feature wall cladding & dry lay selection",
          unit: "SQM",
          quantity: 65,
          unit_price: 1900,
          total: 123500,
        },
        {
          id: "item-32",
          description:
            "Custom brushed champagne brass decorative screens & divider partitions",
          unit: "L.S.",
          quantity: 1,
          unit_price: 65000,
          total: 65000,
        },
        {
          id: "item-33",
          description:
            "High-gloss lacquer ceiling details with concealed indirect linear lighting",
          unit: "L.S.",
          quantity: 1,
          unit_price: 48000,
          total: 48000,
        },
        {
          id: "item-34",
          description:
            "Imported Italian designer furniture curation, staging & accessorizing package",
          unit: "L.S.",
          quantity: 1,
          unit_price: 192071,
          total: 192071,
        },
      ],
      subtotal: 428571,
      vat_rate: 0.05,
      vat_amount: 21429,
      total_amount: 450000,
      payment_milestones: [
        {
          id: "ms-31",
          percentage: 20,
          description: "Advance Payment upon Styling Brief Sign-off",
          amount: 90000,
        },
        {
          id: "ms-32",
          percentage: 40,
          description: "Upon Marble Cladding Installation Complete",
          amount: 180000,
        },
        {
          id: "ms-33",
          percentage: 40,
          description: "Upon Staging Delivery & Final Client Walkthrough",
          amount: 180000,
        },
      ],
      notes:
        "Quote valid for 30 days. Marble selection held with supplier for 14 calendar days.",
      created_by: 5,
      creator_name: "Asma (Lead Interior Designer)",
      created_at: "2026-09-08T10:00:00Z",
      updated_at: "2026-09-15T12:00:00Z",
    },

    // 5. Goldland Contracting LLC - DDA Business Bay Tower
    {
      id: 5,
      quote_number: "GL-QT-2026-089",
      tenant_id: 1,
      operating_company: "goldland",
      company_name: "Goldland Contracting LLC",
      trn_number: "100234567800003",
      client_name: "Omniyat Commercial Developments",
      client_company: "Omniyat Properties",
      client_phone: "+971 4 456 7890",
      client_email: "commercial@omniyat.ae",
      project_id: 2,
      project_name: "DDA Commercial Tower Approval - Business Bay",
      issue_date: "2026-09-22",
      valid_until: "2026-10-22",
      currency: "AED",
      status: "sent",
      line_items: [
        {
          id: "item-41",
          description:
            "Dubai Development Authority (DDA) comprehensive structural alteration review & stamping",
          unit: "L.S.",
          quantity: 1,
          unit_price: 28000,
          total: 28000,
        },
        {
          id: "item-42",
          description:
            "Egress staircase modification & emergency escape compliance package calculation",
          unit: "L.S.",
          quantity: 1,
          unit_price: 20000,
          total: 20000,
        },
        {
          id: "item-43",
          description:
            "DDA portal submission handling, revision comments management & final NOC certificate",
          unit: "L.S.",
          quantity: 1,
          unit_price: 13905,
          total: 13905,
        },
      ],
      subtotal: 61905,
      vat_rate: 0.05,
      vat_amount: 3095,
      total_amount: 65000,
      payment_milestones: [
        {
          id: "ms-41",
          percentage: 50,
          description: "Mobilization & Engineering Package Preparation",
          amount: 32500,
        },
        {
          id: "ms-42",
          percentage: 50,
          description: "Upon DDA Final Approval & Alteration Permit Release",
          amount: 32500,
        },
      ],
      notes:
        "Official DDA engineering review fee included. Revisions up to 3 cycles included at no extra charge.",
      created_by: 0,
      creator_name: "Navas (Managing Director)",
      created_at: "2026-09-22T08:30:00Z",
      updated_at: "2026-10-01T11:00:00Z",
    },
  ];

  return quotations;
};
