import type { QuoteTermsSnapshot } from "../../types";

/**
 * Goldland's approved terms, the same text the database seeds as published
 * version 1. Used only by the demo (no database), so quotations there look
 * like real ones.
 */
export const DEMO_TERMS: QuoteTermsSnapshot = {
  version: 1,
  introduction:
    "As per your requirement, we are pleased to have the opportunity of submitting our best offer for the above-mentioned project.",
  preamble:
    "Please note the points below for your knowledge. We have the right to hold or cancel the project if the client does not comply with the terms and conditions below.",
  clauses: [
    {
      id: "gt-1",
      text: "To apply for certificates:",
      items: [
        "The appointed fire contractor schedules the DCD inspection.",
        "The client needs to provide all mandatory documents or attend the DCD inspection.",
      ],
    },
    {
      id: "gt-2",
      text: "It is illegal to commence works at the site before getting the authorities' approval, or to occupy the premises without the authorities' completion.",
    },
    {
      id: "gt-3",
      text: "We have been appointed for obtaining a fit-out permit and drawing approvals. All fit-out execution (MEP, civil works and other related works) in this project will be executed and undertaken by the client.",
    },
    {
      id: "gt-4",
      text: "Payment for existing copies of drawings is excluded from this quote. We will share the link at that time, and the client can pay the authority directly.",
    },
    {
      id: "gt-5",
      text: "We will not be liable or responsible for any performance in construction activity, any penalty or violation, job quality and duration, any commercial terms and payments agreed between the contractors, site safety, or the landlord.",
    },
    {
      id: "gt-6",
      text: "If any penalty or fine occurs due to any authority or other violations, we will not be responsible; the client should take all required corrective action immediately and bear all the costs for it.",
    },
    {
      id: "gt-7",
      text: "Any additional service will be charged extra (consultation, supervision, revisions, modifications, exceptions, simple adjustments, site visits, etc.). The advance payment will not be refunded, except for issues on our side after preparation of the layouts.",
    },
    {
      id: "gt-8",
      text: "The client should pay us all authority payments on time.",
    },
    {
      id: "gt-9",
      text: "It is the client's responsibility to make sure that their execution contractors know and follow the authorities' standard rules and requirements, and provide the necessary certification related to execution requirements.",
    },
  ],
  closing:
    "Our quotation is as per your requirement; any additional works will be charged extra. We look forward to your kind consideration and early response to our quotation.\n\nIf you require any clarification or other information, please feel free to contact us.",
  signatory_name: "",
  signatory_title: "Manager",
};
