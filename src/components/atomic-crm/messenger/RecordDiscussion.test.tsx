import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { StoryWrapper } from "@/test/StoryWrapper";
import type * as LivekitServiceModule from "../meetings/livekitService";
import type * as RecordDiscussionApiModule from "./recordDiscussionApi";
import type { RecordDiscussionSummary } from "./recordDiscussionApi";

const api = vi.hoisted(() => ({
  openRecordDiscussion: vi.fn<(type: string, id: unknown) => Promise<number>>(),
  fetchRecordDiscussion:
    vi.fn<
      (type: string, id: unknown) => Promise<RecordDiscussionSummary | null>
    >(),
}));

vi.mock("./recordDiscussionApi", async (importOriginal) => ({
  ...(await importOriginal<typeof RecordDiscussionApiModule>()),
  openRecordDiscussion: api.openRecordDiscussion,
  fetchRecordDiscussion: api.fetchRecordDiscussion,
}));
vi.mock("../meetings/livekitService", async (importOriginal) => ({
  ...(await importOriginal<typeof LivekitServiceModule>()),
  isSupabaseBackendAvailable: () => true,
}));

import {
  RecordDiscussionButton,
  RecordDiscussionPanel,
} from "./RecordDiscussion";

/** Shows the current address, so a test can see where a click went. */
const LocationProbe = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  return (
    <>
      <output aria-label="Current page">
        {location.pathname + location.search}
      </output>
      {children}
    </>
  );
};

const renderWithRouter = (node: ReactNode) =>
  render(<StoryWrapper layout={LocationProbe}>{node}</StoryWrapper>);

beforeEach(() => {
  api.openRecordDiscussion.mockReset();
  api.fetchRecordDiscussion.mockReset();
});

describe("RecordDiscussionPanel", () => {
  it("starts the lead's discussion and opens it in Messenger", async () => {
    api.fetchRecordDiscussion.mockResolvedValue(null);
    api.openRecordDiscussion.mockResolvedValue(22);
    const screen = await renderWithRouter(
      <RecordDiscussionPanel recordType="deal" recordId={101} />,
    );

    await expect.element(screen.getByText(/No discussion yet/)).toBeVisible();
    await screen.getByRole("button", { name: "Start discussion" }).click();

    await expect
      .element(screen.getByRole("status", { name: "Current page" }))
      .toHaveTextContent("/messages?c=22");
    expect(api.openRecordDiscussion).toHaveBeenCalledWith("deal", 101);
  });

  it("shows the latest messages as plain text, like a timeline entry", async () => {
    api.fetchRecordDiscussion.mockResolvedValue({
      conversationId: 22,
      latestMessages: [
        {
          id: 2,
          body: "<b>asking discount</b>",
          sender_name: "Goldland Media",
          created_at: "2026-12-22T09:40:00Z",
        },
      ],
    });
    const screen = await renderWithRouter(
      <RecordDiscussionPanel recordType="project" recordId={7} />,
    );

    await expect
      .element(screen.getByText("<b>asking discount</b>"))
      .toBeVisible();
    await expect.element(screen.getByText("Goldland Media:")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Open chat" }))
      .toBeVisible();
  });

  it("offers to join when the person is not a member yet", async () => {
    api.fetchRecordDiscussion.mockResolvedValue({
      conversationId: 22,
      latestMessages: null,
    });
    const screen = await renderWithRouter(
      <RecordDiscussionPanel recordType="deal" recordId={101} />,
    );

    await expect
      .element(screen.getByRole("button", { name: "Join discussion" }))
      .toBeVisible();
    await expect
      .element(screen.getByText(/Join to read and reply/))
      .toBeVisible();
  });
});

describe("RecordDiscussionButton", () => {
  it("explains a refusal and stays on the page", async () => {
    api.openRecordDiscussion.mockRejectedValue(
      new Error("This record is not available to you."),
    );
    const screen = await renderWithRouter(
      <RecordDiscussionButton recordType="deal" recordId={101} />,
    );

    await screen.getByRole("button", { name: "Discuss" }).click();

    await expect
      .element(screen.getByText("This record is not available to you."))
      .toBeVisible();
    expect(
      screen.getByRole("status", { name: "Current page" }).element()
        .textContent,
    ).toBe("/");
  });
});
