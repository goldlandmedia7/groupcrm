import { describe, expect, it } from "vitest";
import {
  MAX_NOTE_LENGTH,
  cleanDraft,
  noteDraftError,
} from "./projectNoteLabels";

describe("noteDraftError", () => {
  it("refuses an empty or blank note", () => {
    expect(
      noteDraftError({ kind: "comment", review_status: null, text: "  " }),
    ).toBe("Write something before posting.");
  });

  it("refuses a note longer than the database accepts", () => {
    const text = "a".repeat(MAX_NOTE_LENGTH + 1);
    expect(noteDraftError({ kind: "comment", review_status: null, text })).toBe(
      `Keep it under ${MAX_NOTE_LENGTH} characters.`,
    );
  });

  it("asks for a verdict on a review", () => {
    expect(
      noteDraftError({ kind: "review", review_status: null, text: "ok" }),
    ).toBe("Choose how the project is doing.");
    expect(
      noteDraftError({ kind: "review", review_status: "at_risk", text: "ok" }),
    ).toBeNull();
  });
});

describe("cleanDraft", () => {
  it("drops the verdict from a comment and trims the text", () => {
    expect(
      cleanDraft({
        kind: "comment",
        review_status: "at_risk",
        text: "  Done  ",
      }),
    ).toEqual({ kind: "comment", review_status: null, text: "Done" });
  });
});
