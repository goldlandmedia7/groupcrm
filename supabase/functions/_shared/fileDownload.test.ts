import { describe, expect, it } from "vitest";
import {
  downloadFileName,
  opensInline,
  parseDownloadRequest,
} from "./fileDownload";

describe("parseDownloadRequest", () => {
  it("accepts a file id and defaults to a download", () => {
    expect(parseDownloadRequest({ file_id: 42 })).toEqual({
      ok: true,
      fileId: 42,
      mode: "download",
    });
  });

  it("accepts a view request", () => {
    expect(parseDownloadRequest({ file_id: 7, mode: "view" })).toEqual({
      ok: true,
      fileId: 7,
      mode: "view",
    });
  });

  it.each([
    [null],
    ["42"],
    [{}],
    [{ file_id: "42" }],
    [{ file_id: 0 }],
    [{ file_id: -3 }],
    [{ file_id: 1.5 }],
    [{ file_id: Number.MAX_SAFE_INTEGER + 1 }],
  ])("refuses %j", (body) => {
    expect(parseDownloadRequest(body).ok).toBe(false);
  });

  it("refuses an unknown mode", () => {
    expect(parseDownloadRequest({ file_id: 1, mode: "delete" })).toEqual({
      ok: false,
      message: "mode must be download or view.",
    });
  });
});

describe("opensInline", () => {
  it("shows PDFs and images in the browser when asked", () => {
    expect(opensInline("view", "pdf")).toBe(true);
    expect(opensInline("view", "JPG")).toBe(true);
  });

  it("downloads drawings, Office files and archives even when asked to view", () => {
    expect(opensInline("view", "dwg")).toBe(false);
    expect(opensInline("view", "docx")).toBe(false);
    expect(opensInline("view", "zip")).toBe(false);
  });

  it("downloads everything in download mode", () => {
    expect(opensInline("download", "pdf")).toBe(false);
  });
});

describe("downloadFileName", () => {
  it("keeps an ordinary name", () => {
    expect(downloadFileName("GA plan rev 2.dwg")).toBe("GA plan rev 2.dwg");
  });

  it("removes quotes, slashes and control characters", () => {
    expect(downloadFileName('a"b\\c/d\r\ne.pdf')).toBe("a b c d e.pdf");
  });

  it("falls back to a generic name", () => {
    expect(downloadFileName(' "" ')).toBe("download");
  });
});
