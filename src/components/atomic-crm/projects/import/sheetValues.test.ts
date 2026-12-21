import { describe, expect, it } from "vitest";
import { cleanText, isFiller, readAuthorities, readDate } from "./sheetValues";

describe("readAuthorities", () => {
  it("returns the authorities in the order they are written", () => {
    expect(readAuthorities("DCD, DM & DEWA")).toEqual(["DCD", "DM", "DEWA"]);
  });

  it("recognises common misspellings from the sheet", () => {
    expect(readAuthorities("TRAKHES / NAKEEL")).toEqual([
      "TRAKHEES",
      "NAKHEEL",
    ]);
    expect(readAuthorities("MALL MANAGEMENT")).toEqual(["BUILDING MANAGEMENT"]);
  });

  it("does not read DM inside another word or code", () => {
    expect(readAuthorities("DMC")).toEqual(["DMC"]);
    expect(readAuthorities("ADMIN OFFICE")).toEqual([]);
  });

  it("returns nothing for services that are not authorities", () => {
    expect(readAuthorities("DRAWING ONLY")).toEqual([]);
    expect(readAuthorities("")).toEqual([]);
  });
});

describe("readDate", () => {
  it.each([
    ["2026-03-15", "2026-03-15"],
    ["15 Nov 2025", "2025-11-15"],
    ["JUN-28-2026", "2026-06-28"],
    ["31-Aug-26", "2026-08-31"],
    ["05/04/2026", "2026-04-05"],
    ["04/25/2026", "2026-04-25"],
  ])("reads %s as %s", (cell, expected) => {
    expect(readDate(cell)).toBe(expected);
  });

  it("refuses dates that do not exist and free text", () => {
    expect(readDate("31/02/2026")).toBeUndefined();
    expect(readDate("work completed")).toBeUndefined();
    expect(readDate("")).toBeUndefined();
  });
});

describe("cell helpers", () => {
  it("treats dots and dashes as an empty cell", () => {
    expect(isFiller("...")).toBe(true);
    expect(isFiller(" - ")).toBe(true);
    expect(isFiller("DM")).toBe(false);
  });

  it("collapses whitespace and line breaks", () => {
    expect(cleanText("  Villa\n  fit-out  ")).toBe("Villa fit-out");
    expect(cleanText(undefined)).toBe("");
  });
});
