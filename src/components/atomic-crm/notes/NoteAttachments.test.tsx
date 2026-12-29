import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { ContactNote } from "../types";
import { NoteAttachments } from "./NoteAttachments";

const signNoteFile = vi.hoisted(() => vi.fn());
vi.mock("../providers/supabase/storage", () => ({ signNoteFile }));

const show = (attachments: unknown[]) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NoteAttachments note={{ attachments } as ContactNote} />
    </QueryClientProvider>,
  );

const PRIVATE = {
  title: "plan.pdf",
  src: "3/a.pdf",
  path: "3/a.pdf",
  bucket: "note-files",
};

describe("NoteAttachments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens a private file through its temporary link", async () => {
    signNoteFile.mockResolvedValue("https://x/signed");
    const screen = await show([PRIVATE]);

    await expect
      .element(screen.getByRole("link", { name: "plan.pdf" }))
      .toHaveAttribute("href", "https://x/signed");
  });

  it("shows only the name of a file the person may not open", async () => {
    signNoteFile.mockRejectedValue(new Error("no"));
    const screen = await show([PRIVATE]);

    await expect.element(screen.getByText("plan.pdf")).toBeVisible();
    await expect
      .element(screen.getByText("plan.pdf"))
      .not.toHaveAttribute("href");
  });

  it("still opens files saved before they were private", async () => {
    const screen = await show([{ title: "old.pdf", src: "https://x/old.pdf" }]);

    await expect
      .element(screen.getByRole("link", { name: "old.pdf" }))
      .toHaveAttribute("href", "https://x/old.pdf");
    expect(signNoteFile).not.toHaveBeenCalled();
  });
});
