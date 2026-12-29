import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RAFile } from "../../types";
import { signNoteFile, uploadIfNew, withUploadedNoteFiles } from "./storage";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  upload: vi.fn(),
  sign: vi.fn(),
  tenantOf: vi.fn(),
}));

vi.mock("./supabase", () => ({
  getSupabaseClient: () => ({
    storage: { from: mocks.from },
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, id: number) => ({
          single: () => mocks.tenantOf(table, id),
        }),
      }),
    }),
  }),
}));

const picked = (name: string): RAFile => {
  const rawFile = new File(["x"], name, { type: "application/pdf" });
  return { rawFile, title: name, src: URL.createObjectURL(rawFile) };
};

describe("file storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upload.mockResolvedValue({ error: null });
    mocks.sign.mockResolvedValue({ data: { signedUrl: "https://x/signed" } });
    mocks.tenantOf.mockResolvedValue({ data: { tenant_id: 3 }, error: null });
    mocks.from.mockReturnValue({
      upload: mocks.upload,
      createSignedUrl: mocks.sign,
      getPublicUrl: (path: string) => ({
        data: { publicUrl: `https://x/public/${path}` },
      }),
    });
  });

  it("stores a note's file privately, in its contact's company", async () => {
    const note = await withUploadedNoteFiles({
      contact_id: 12,
      attachments: [picked("plan.pdf")],
    });

    expect(mocks.tenantOf).toHaveBeenCalledWith("contacts", 12);
    expect(mocks.from).toHaveBeenCalledWith("note-files");
    const [file] = note.attachments!;
    expect(file.path).toMatch(/^3\/[\w-]{36}\.pdf$/);
    expect(file.bucket).toBe("note-files");
    expect(file.src).not.toContain("http");
  });

  it("uses the deal's company for a deal note", async () => {
    await withUploadedNoteFiles({ deal_id: 5, attachments: [picked("a.pdf")] });

    expect(mocks.tenantOf).toHaveBeenCalledWith("deals", 5);
  });

  it("does not upload a stored note file again when the note is edited", async () => {
    const stored = {
      title: "plan.pdf",
      src: "3/a.pdf",
      path: "3/a.pdf",
      bucket: "note-files",
    } as RAFile;

    const note = await withUploadedNoteFiles({
      contact_id: 12,
      attachments: [stored],
    });

    expect(note.attachments).toEqual([stored]);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("does not save the note when the file fails to upload", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.upload.mockResolvedValue({ error: new Error("refused") });

    await expect(
      withUploadedNoteFiles({ contact_id: 12, attachments: [picked("a.pdf")] }),
    ).rejects.toThrow("Failed to upload attachment");
  });

  it("keeps avatars and logos on public links", async () => {
    const avatar = await uploadIfNew(picked("me.png"));

    expect(mocks.from).toHaveBeenCalledWith("attachments");
    expect(avatar.src).toContain("https://x/public/");
  });

  it("opens a private file through a link that expires", async () => {
    expect(await signNoteFile("3/a.pdf")).toBe("https://x/signed");
    expect(mocks.sign).toHaveBeenCalledWith("3/a.pdf", 3600);
  });
});
