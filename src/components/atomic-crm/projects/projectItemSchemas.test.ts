import { describe, expect, it } from "vitest";
import { validateForm } from "../misc/validation/formErrors";
import {
  dailyLogSchema,
  documentSchema,
  teamMemberSchema,
} from "./projectItemSchemas";
import { meetingSchema } from "../meetings/meetingSchema";
import { postSchema } from "../feed/feedSchema";
import { convertLeadSchema } from "../deals/convertLeadSchema";

const TODAY = "2026-12-18";

describe("project item schemas", () => {
  it("refuses a future daily log, negative manpower and an empty summary", () => {
    const result = validateForm(dailyLogSchema(TODAY), {
      date: "2026-12-19",
      authorName: "Junaid",
      workSummary: " ",
      manpowerCount: "-2",
      manpowerBreakdown: "",
      materialsReceived: "",
      weatherCondition: "",
      blockers: "",
    });
    expect(result.errors).toEqual({
      date: "A daily log cannot be for a future date",
      workSummary: "Work executed is required",
      manpowerCount: "Manpower cannot be negative",
    });
  });

  it("checks document dates, links and the submission date", () => {
    const result = validateForm(documentSchema, {
      authority: "Dubai Municipality (DM)",
      category: "permit",
      title: "Building permit",
      referenceNo: "DM-1",
      status: "under_review",
      submissionDate: "",
      expiryDate: "2026-01-01",
      fileUrl: "javascript:alert(1)",
      notes: "",
    });
    expect(result.errors).toEqual({
      submissionDate: "Enter the submission date",
      fileUrl: "Enter a full link starting with https://",
    });

    const expiry = validateForm(documentSchema, {
      authority: "DEWA",
      category: "noc",
      title: "NOC",
      referenceNo: "D-2",
      status: "approved",
      submissionDate: "2026-06-01",
      expiryDate: "2026-05-01",
      fileUrl: "",
      notes: "",
    });
    expect(expiry.errors).toEqual({
      expiryDate: "Expiry date cannot be before the submission date",
    });
  });

  it("needs a way to reach a primary contact", () => {
    const result = validateForm(teamMemberSchema, {
      name: "Omar",
      role: "Client Representative",
      company: "",
      phone: "",
      email: "",
      isPrimary: true,
    });
    expect(result.errors).toEqual({
      phone: "A primary contact needs a phone number or email",
    });
  });
});

describe("other form schemas", () => {
  const now = new Date("2026-12-18T10:00:00");

  it("only schedules meetings in the future, for a sane duration", () => {
    const result = validateForm(meetingSchema(now), {
      title: "Site review",
      kind: "scheduled",
      start: "2026-12-17T10:00",
      duration: "600",
      agenda: "",
    });
    expect(result.errors).toEqual({
      duration: "A meeting can last at most 8 hours",
      start: "Choose a time in the future",
    });
    expect(
      validateForm(meetingSchema(now), {
        title: "Now",
        kind: "instant",
        start: "2026-12-17T10:00",
        duration: "30",
        agenda: "",
      }).success,
    ).toBe(true);
  });

  it("asks who an appreciation post is for", () => {
    const result = validateForm(postSchema, {
      tenantId: 1,
      type: "appreciation",
      title: "",
      content: "Thanks for the quick DEWA approval",
      badge: "fast_approvals",
      recipientName: "",
    });
    expect(result.errors).toEqual({
      recipientName: "Choose the colleague you are recognising",
    });
  });

  it("refuses a past completion date when converting a lead", () => {
    const result = validateForm(convertLeadSchema(TODAY), {
      contractValue: "-5",
      targetDate: "2026-12-01",
      engineerId: "",
      siteLocation: "",
      scope: "",
      advanceAmount: "10000",
      advancePaidOn: TODAY,
      advanceMethod: "cash",
      advanceReference: "",
    });
    expect(result.errors).toEqual({
      contractValue: "Contract value cannot be negative",
      targetDate: "Target completion cannot be in the past",
      siteLocation: "Site location is required",
    });
  });
});
