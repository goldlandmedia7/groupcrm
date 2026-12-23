import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import {
  BoardSkeleton,
  CardListSkeleton,
  ChatSkeleton,
  DashboardSkeleton,
  DetailSkeleton,
  FeedSkeleton,
  FormSkeleton,
  LinesSkeleton,
  ListPageSkeleton,
  MessageListSkeleton,
  PageSkeleton,
  StatCardsSkeleton,
  TableSkeleton,
} from "./Skeletons";

describe("Skeletons", () => {
  it.each([
    ["page", <PageSkeleton key="a" label="Loading page" />, "Loading page"],
    [
      "list page",
      <ListPageSkeleton key="b" label="Loading projects" stats={4} chips={3} />,
      "Loading projects",
    ],
    [
      "table",
      <TableSkeleton key="c" label="Loading quotations" />,
      "Loading quotations",
    ],
    [
      "cards",
      <CardListSkeleton key="d" label="Loading invoices" />,
      "Loading invoices",
    ],
    ["board", <BoardSkeleton key="e" label="Loading leads" />, "Loading leads"],
    [
      "detail",
      <DetailSkeleton key="f" label="Loading contact" />,
      "Loading contact",
    ],
    ["chat", <ChatSkeleton key="g" />, "Loading messages"],
    ["messages", <MessageListSkeleton key="h" />, "Loading messages"],
    ["feed", <FeedSkeleton key="i" />, "Loading posts"],
    [
      "form",
      <FormSkeleton key="j" label="Loading settings" />,
      "Loading settings",
    ],
    [
      "lines",
      <LinesSkeleton key="k" label="Loading checklist" />,
      "Loading checklist",
    ],
    ["dashboard", <DashboardSkeleton key="l" />, "Loading dashboard"],
  ])("tells screen readers the %s is loading", async (_, element, label) => {
    const screen = await render(element);

    const status = screen.getByRole("status", { name: label });
    await expect.element(status).toBeInTheDocument();
    expect(status.element().getAttribute("aria-busy")).toBe("true");
    // One announcement per skeleton, not one per bar.
    expect(screen.getByRole("status").all()).toHaveLength(1);
  });

  it("keeps the figure tiles out of the screen reader announcement", async () => {
    const screen = await render(<StatCardsSkeleton />);

    expect(screen.getByRole("status").query()).toBeNull();
    expect(
      screen.container.firstElementChild?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("stops the shimmer for people who reduce motion", async () => {
    const screen = await render(<LinesSkeleton lines={1} />);

    const bar = screen.container.querySelector('[data-slot="skeleton"]');
    expect(bar?.className).toContain("motion-reduce:animate-none");
  });
});
