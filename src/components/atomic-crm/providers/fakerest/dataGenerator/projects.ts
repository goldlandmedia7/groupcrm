import type { Db } from "./types";
import type { Project, ProjectMilestone } from "../../../types";
import { PROJECT_STAGE_LABELS } from "../../../projects/projectStages";

export const GOLDLAND_STAGES = PROJECT_STAGE_LABELS;
export const ABBADI_STAGES = PROJECT_STAGE_LABELS;
export const CASAVERA_STAGES = PROJECT_STAGE_LABELS;

const createMilestones = (
  stages: string[],
  completedCount: number,
): ProjectMilestone[] => {
  return stages.map((title, idx) => ({
    id: `m-${idx + 1}`,
    title,
    completed: idx < completedCount,
    completed_at: idx < completedCount ? "2026-10-15" : undefined,
    due_date: "2026-12-01",
    notes:
      idx === completedCount
        ? "Currently active in portal workflow."
        : undefined,
  }));
};

export const generateProjects = (db: Db): Project[] => {
  const projects: Project[] = [
    // 1. Goldland Contracting LLC (Approvals & Engineering)
    {
      id: 1,
      reference_no: "GL-PRJ-2026-001",
      name: "Retail Flagship Fit-out Permit - Dubai Mall Fashion Avenue",
      tenant_id: 1,
      deal_id: 3,
      company_id: db.companies[0]?.id ?? 1,
      engineer_id: 6, // Faseela / Arshad
      status: "in_progress",
      current_stage: "Inspection",
      progress_percent: 88,
      contract_value: 250000,
      start_date: "2026-09-01",
      target_completion_date: "2026-12-15",
      site_location: "Fashion Avenue, Dubai Mall, Downtown Dubai",
      scope_summary:
        "Dubai Municipality and Emaar approvals for 3,500 sq ft luxury boutique retail fit-out.",
      milestones: createMilestones(GOLDLAND_STAGES, 6),
      daily_logs: [
        {
          id: "log-1",
          date: "2026-11-21",
          author_name: "Shafi (Site Supervisor)",
          author_role: "Site Safety & Supervisor",
          work_summary:
            "Conducted site readiness inspection with Emaar facilities team. Verified clear ceiling access for DCD smoke detector sensor testing.",
          manpower_count: 8,
          manpower_breakdown:
            "4 Gypsum installers, 2 Electricians, 1 Painter, 1 Safety Supervisor",
          materials_received:
            "Promat fire-rated boards (40 pcs), LED channel profiles from Al Naboodah",
          weather_site_condition:
            "Indoor conditioned environment (23°C), mall night permit active",
          photos_count: 6,
          created_at: "2026-11-21T17:30:00Z",
        },
        {
          id: "log-2",
          date: "2026-11-20",
          author_name: "Faseela (Permitting Specialist)",
          author_role: "Permitting Lead",
          work_summary:
            "Uploaded revised architectural drawings response to DM building inspection portal under application #DM-2026-9941. Booked site inspection for Thursday.",
          manpower_count: 0,
          weather_site_condition: "Office submission clearance",
          created_at: "2026-11-20T14:15:00Z",
        },
        {
          id: "log-3",
          date: "2026-11-18",
          author_name: "Shafi (Site Supervisor)",
          author_role: "Site Safety & Supervisor",
          work_summary:
            "Framing inspection passed by consultant representative. Subcontractor began secondary HVAC duct insulation.",
          manpower_count: 6,
          manpower_breakdown: "3 HVAC tech, 2 Carpenters, 1 Supervisor",
          materials_received: "Duct acoustic liner 50mm",
          weather_site_condition: "Normal site condition",
          photos_count: 4,
          created_at: "2026-11-18T16:00:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-1",
          authority: "Dubai Municipality (DM)",
          category: "permit",
          title: "Fit-out Building Permit (Decor)",
          reference_no: "DM/BP/2026/049182",
          status: "approved",
          submission_date: "2026-09-12",
          approval_date: "2026-10-04",
          expiry_date: "2027-04-04",
          file_type: "PDF",
          file_size: "3.2 MB",
          notes:
            "Approved with condition of night-time debris haulage through Service Gate 4.",
        },
        {
          id: "doc-2",
          authority: "Dubai Civil Defence (DCD)",
          category: "drawing",
          title: "Fire Protection & Alarm Layout Approval",
          reference_no: "DCD/FPA/2026/77810",
          status: "approved",
          submission_date: "2026-09-20",
          approval_date: "2026-10-18",
          expiry_date: "2027-10-18",
          file_type: "PDF",
          file_size: "5.8 MB",
          notes:
            "Sprinkler head relocation approved by DCD Inspector Eng. Mansoor.",
        },
        {
          id: "doc-3",
          authority: "Emaar Properties PJSC",
          category: "noc",
          title: "Master Developer Fit-out NOC & Gate Passes",
          reference_no: "EMAAR/DMALL/FA/2026/911",
          status: "approved",
          submission_date: "2026-09-05",
          approval_date: "2026-09-28",
          expiry_date: "2026-12-31",
          file_type: "PDF",
          file_size: "1.4 MB",
          notes:
            "Security deposit of AED 25,000 deposited with Emaar Retail Management.",
        },
        {
          id: "doc-4",
          authority: "Dubai Municipality (DM)",
          category: "handover",
          title: "Final Completion & Occupancy Certificate",
          reference_no: "DM/COC/PENDING",
          status: "pending_submission",
          submission_date: "2026-12-05",
          file_type: "PDF",
          notes:
            "Scheduled for submission following site final inspection next week.",
        },
      ],
      team_members: [
        {
          id: "tm-1",
          user_id: 0,
          name: "Navas",
          role: "Project Director / Managing Director",
          company: "Goldland Contracting LLC",
          phone: "+971 50 123 4567",
          email: "navas@goldlandcontracting.com",
          is_primary_contact: true,
        },
        {
          id: "tm-2",
          user_id: 6,
          name: "Faseela",
          role: "Permitting Specialist",
          company: "Goldland Contracting LLC",
          phone: "+971 55 987 6543",
          email: "faseela@goldlandcontracting.com",
        },
        {
          id: "tm-3",
          user_id: 13,
          name: "Shafi",
          role: "Site Safety & Supervisor",
          company: "Goldland Contracting LLC",
          phone: "+971 52 443 2190",
          email: "shafi@goldlandcontracting.com",
        },
        {
          id: "tm-4",
          name: "Christian Dior Boutiques UAE",
          role: "Client Project Representative",
          company: "LVMH Fashion Middle East",
          phone: "+971 4 330 8820",
          email: "retail.ops@dior.ae",
          is_primary_contact: false,
        },
      ],
      created_at: "2026-09-01T08:00:00Z",
      updated_at: "2026-11-21T14:30:00Z",
    },
    {
      id: 2,
      reference_no: "GL-PRJ-2026-002",
      name: "DDA Commercial Tower Approval - Business Bay",
      tenant_id: 1,
      deal_id: 0,
      company_id: db.companies[1]?.id ?? 2,
      engineer_id: 0, // Navas
      status: "in_progress",
      current_stage: "Comments Received",
      progress_percent: 62,
      contract_value: 65000,
      start_date: "2026-10-01",
      target_completion_date: "2026-12-30",
      site_location: "Cluster 4, Business Bay, Dubai",
      scope_summary:
        "Dubai Development Authority (DDA) structural review and MEP clearance for 3 floors.",
      milestones: createMilestones(GOLDLAND_STAGES, 3),
      daily_logs: [
        {
          id: "log-21",
          date: "2026-11-21",
          author_name: "Rasiba (Senior Architect)",
          author_role: "Architectural Lead",
          work_summary:
            "Addressed DDA zoning comment regarding staircase egress door swing direction. Structural model updated in Revit.",
          manpower_count: 0,
          created_at: "2026-11-21T11:00:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-21",
          authority: "Dubai Development Authority (DDA)",
          category: "permit",
          title: "DDA Building Alteration Approval",
          reference_no: "DDA/COM/2026/1844",
          status: "under_review",
          submission_date: "2026-10-22",
          file_type: "PDF",
          file_size: "8.1 MB",
          notes: "Waiting on final egress clearance comment resolution.",
        },
      ],
      team_members: [
        {
          id: "tm-21",
          user_id: 0,
          name: "Navas",
          role: "Managing Director & Principal Consultant",
          company: "Goldland Contracting LLC",
          phone: "+971 50 123 4567",
          email: "navas@goldlandcontracting.com",
          is_primary_contact: true,
        },
        {
          id: "tm-22",
          user_id: 4,
          name: "Rasiba",
          role: "Senior Architect",
          company: "Goldland Contracting LLC",
          phone: "+971 50 812 3456",
          email: "rasiba@goldlandcontracting.com",
        },
      ],
      created_at: "2026-10-01T09:00:00Z",
      updated_at: "2026-11-21T11:00:00Z",
    },

    // 2. Abbadi Tech Technical Services LLC (MEP & Technical Operations)
    {
      id: 3,
      reference_no: "AT-PRJ-2026-001",
      name: "Compound MEP Annual Maintenance - Dubai Hills Estate",
      tenant_id: 2,
      deal_id: 11,
      company_id: db.companies[2]?.id ?? 3,
      engineer_id: 7, // Sadiq / Junaid
      status: "in_progress",
      current_stage: "Inspection",
      progress_percent: 88,
      contract_value: 210000,
      start_date: "2026-08-15",
      target_completion_date: "2027-08-15",
      site_location: "Maple 2, Dubai Hills Estate, Dubai",
      scope_summary:
        "Complete MEP quarterly preventive maintenance for 24 luxury residential villas.",
      milestones: createMilestones(ABBADI_STAGES, 5),
      daily_logs: [
        {
          id: "log-31",
          date: "2026-11-21",
          author_name: "Sadiq (Senior MEP Project Engineer)",
          author_role: "Lead MEP Engineer",
          work_summary:
            "Completed quarterly chiller chemical wash and fan coil filter sanitization for Villas 14 through 18. Checked water booster pump pressure transducers.",
          manpower_count: 5,
          manpower_breakdown: "3 HVAC technicians, 2 Plumbers",
          materials_received:
            "Coil cleaner chemical (5 drums), replacement pressure relief valves",
          weather_site_condition: "Outdoor 31°C, clear sky",
          created_at: "2026-11-21T15:45:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-31",
          authority: "Emaar Community Management",
          category: "noc",
          title: "Annual Compound Maintenance Access Gate Pass",
          reference_no: "ECM/DHE/AMC/2026-88",
          status: "approved",
          submission_date: "2026-08-01",
          approval_date: "2026-08-14",
          expiry_date: "2027-08-14",
          file_type: "PDF",
          file_size: "1.1 MB",
        },
      ],
      team_members: [
        {
          id: "tm-31",
          user_id: 3,
          name: "Abrar",
          role: "Operations Director",
          company: "Abbadi Tech Technical Services LLC",
          phone: "+971 50 334 5566",
          email: "abrar@abbaditech.com",
          is_primary_contact: true,
        },
        {
          id: "tm-32",
          user_id: 7,
          name: "Sadiq",
          role: "Senior MEP Project Engineer",
          company: "Abbadi Tech Technical Services LLC",
          phone: "+971 56 456 7890",
          email: "sadiq@abbaditech.com",
        },
      ],
      created_at: "2026-08-15T07:30:00Z",
      updated_at: "2026-11-21T16:00:00Z",
    },
    {
      id: 4,
      reference_no: "AT-PRJ-2026-002",
      name: "DEWA Load Enhancement & Substation Upgrade - Emirates Hills",
      tenant_id: 2,
      deal_id: 7,
      company_id: db.companies[3]?.id ?? 4,
      engineer_id: 10, // Samson / Sadiq
      status: "in_progress",
      current_stage: "Approved",
      progress_percent: 75,
      contract_value: 180000,
      start_date: "2026-10-10",
      target_completion_date: "2027-01-20",
      site_location: "Sector P, Emirates Hills, Dubai",
      scope_summary:
        "DEWA 350kW power enhancement, main distribution panel upgrade and smart home cabling.",
      milestones: createMilestones(ABBADI_STAGES, 4),
      daily_logs: [
        {
          id: "log-41",
          date: "2026-11-21",
          author_name: "Samson (MEP Project Engineer)",
          author_role: "Electrical Project Engineer",
          work_summary:
            "DEWA inspector conducted preliminary site survey for cable trench routing along boundary wall. Ground earthing pit resistance tested at 1.8 ohms.",
          manpower_count: 4,
          manpower_breakdown: "2 Certified electricians, 2 Cable jointers",
          weather_site_condition: "Sunny, dry soil",
          created_at: "2026-11-21T13:00:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-41",
          authority: "Dubai Electricity and Water Authority (DEWA)",
          category: "permit",
          title: "DEWA Power Sanction & SLD Approval",
          reference_no: "DEWA/ELS/2026/09912",
          status: "approved",
          submission_date: "2026-10-14",
          approval_date: "2026-11-02",
          expiry_date: "2027-05-02",
          file_type: "PDF",
          file_size: "4.7 MB",
        },
      ],
      team_members: [
        {
          id: "tm-41",
          user_id: 3,
          name: "Abrar",
          role: "Operations Director",
          company: "Abbadi Tech Technical Services LLC",
          phone: "+971 50 334 5566",
          email: "abrar@abbaditech.com",
          is_primary_contact: true,
        },
        {
          id: "tm-42",
          user_id: 10,
          name: "Samson",
          role: "MEP Project Engineer",
          company: "Abbadi Tech Technical Services LLC",
          phone: "+971 52 889 0012",
          email: "samson@abbaditech.com",
        },
      ],
      created_at: "2026-10-10T10:00:00Z",
      updated_at: "2026-11-21T14:15:00Z",
    },

    // 3. Casavera Interiors LLC (Luxury Interior Fit-out & Renovation)
    {
      id: 5,
      reference_no: "CV-PRJ-2026-001",
      name: "Turnkey Luxury Villa Renovation - Arabian Ranches III",
      tenant_id: 3,
      deal_id: 18,
      company_id: db.companies[4]?.id ?? 5,
      engineer_id: 5, // Asma
      status: "in_progress",
      current_stage: "Approved",
      progress_percent: 75,
      contract_value: 550000,
      start_date: "2026-08-01",
      target_completion_date: "2026-12-20",
      site_location: "Sun Cluster, Arabian Ranches III, Dubai",
      scope_summary:
        "Turnkey luxury fit-out: marble flooring, custom walnut joinery, smart home automation, luxury kitchen.",
      milestones: createMilestones(CASAVERA_STAGES, 5),
      daily_logs: [
        {
          id: "log-51",
          date: "2026-11-21",
          author_name: "Asma (Interior Designer)",
          author_role: "Lead Designer & Project Lead",
          work_summary:
            "Inspected installation of bookmatched Statuario marble slab in formal living room. Approved alignment of hairline brass profiles between tiles.",
          manpower_count: 9,
          manpower_breakdown:
            "4 Marble craftsmen, 3 Joiners, 1 Electrician, 1 Site Lead",
          materials_received:
            "Imported Italian walnut vanity units, Hansgrohe Axor bathroom fixtures",
          weather_site_condition: "Indoor work, air cooling installed",
          photos_count: 8,
          created_at: "2026-11-21T16:20:00Z",
        },
        {
          id: "log-52",
          date: "2026-11-19",
          author_name: "Asma (Interior Designer)",
          author_role: "Lead Designer & Project Lead",
          work_summary:
            "Client site walk with villa owner. Sign-off received on walk-in wardrobe LED channel lighting temperature (3000K Warm White).",
          manpower_count: 7,
          created_at: "2026-11-19T17:00:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-51",
          authority: "Emaar Community Management",
          category: "permit",
          title: "Villa Alteration & Fit-out Permit NOC",
          reference_no: "EMAAR/AR3/SUN/2026/410",
          status: "approved",
          submission_date: "2026-08-10",
          approval_date: "2026-08-25",
          expiry_date: "2027-02-25",
          file_type: "PDF",
          file_size: "2.8 MB",
        },
        {
          id: "doc-52",
          authority: "Dubai Municipality (DM)",
          category: "permit",
          title: "Internal Modification Decor License",
          reference_no: "DM/MOD/2026/8831",
          status: "approved",
          submission_date: "2026-08-15",
          approval_date: "2026-09-02",
          expiry_date: "2027-03-02",
          file_type: "PDF",
          file_size: "3.4 MB",
        },
      ],
      team_members: [
        {
          id: "tm-51",
          user_id: 3,
          name: "Abrar",
          role: "Managing Director",
          company: "Casavera Interiors LLC",
          phone: "+971 50 334 5566",
          email: "abrar@casaverainteriors.com",
          is_primary_contact: true,
        },
        {
          id: "tm-52",
          user_id: 5,
          name: "Asma",
          role: "Lead Interior Designer & Project Lead",
          company: "Casavera Interiors LLC",
          phone: "+971 54 221 9988",
          email: "asma@casaverainteriors.com",
          is_primary_contact: true,
        },
        {
          id: "tm-53",
          user_id: 12,
          name: "Danish",
          role: "Estimation Engineer & Material Procurement",
          company: "Casavera Interiors LLC",
          phone: "+971 52 776 5432",
          email: "danish@casaverainteriors.com",
        },
      ],
      created_at: "2026-08-01T08:00:00Z",
      updated_at: "2026-11-21T17:00:00Z",
    },
    {
      id: 6,
      reference_no: "CV-PRJ-2026-002",
      name: "Luxury Penthouse Interior Staging - Downtown Dubai",
      tenant_id: 3,
      deal_id: 14,
      company_id: db.companies[5]?.id ?? 6,
      engineer_id: 3, // Abrar / Asma
      status: "in_progress",
      current_stage: "Submitted",
      progress_percent: 50,
      contract_value: 450000,
      start_date: "2026-09-15",
      target_completion_date: "2027-01-30",
      site_location: "Il Primo Tower, Opera District, Downtown Dubai",
      scope_summary:
        "Italian marble feature wall, bespoke ceiling details, brass metalwork, and imported Italian furniture.",
      milestones: createMilestones(CASAVERA_STAGES, 4),
      daily_logs: [
        {
          id: "log-61",
          date: "2026-11-20",
          author_name: "Asma (Interior Designer)",
          author_role: "Lead Designer",
          work_summary:
            "Presented physical material samples (Calacatta Viola marble and brushed champagne brass) to VIP client. Samples approved for procurement.",
          manpower_count: 0,
          created_at: "2026-11-20T16:00:00Z",
        },
      ],
      noc_documents: [
        {
          id: "doc-61",
          authority: "Emaar Properties PJSC",
          category: "noc",
          title: "Il Primo Tower Penthouse Interior Works NOC",
          reference_no: "EMAAR/ILPRIMO/2026/044",
          status: "approved",
          submission_date: "2026-09-25",
          approval_date: "2026-10-10",
          expiry_date: "2027-04-10",
          file_type: "PDF",
          file_size: "1.9 MB",
        },
      ],
      team_members: [
        {
          id: "tm-61",
          user_id: 3,
          name: "Abrar",
          role: "Managing Director",
          company: "Casavera Interiors LLC",
          phone: "+971 50 334 5566",
          email: "abrar@casaverainteriors.com",
          is_primary_contact: true,
        },
        {
          id: "tm-62",
          user_id: 5,
          name: "Asma",
          role: "Lead Interior Designer",
          company: "Casavera Interiors LLC",
          phone: "+971 54 221 9988",
          email: "asma@casaverainteriors.com",
        },
      ],
      created_at: "2026-09-15T09:30:00Z",
      updated_at: "2026-11-20T16:30:00Z",
    },
  ];

  return projects;
};
