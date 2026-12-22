import { describe, expect, it } from "vitest";
import type { Conversation } from "../types";
import { discussionRecordLink, discussionSubject } from "./discussionLinks";

const chat = (extra: Partial<Conversation>): Conversation =>
  ({
    id: 1,
    tenant_id: 1,
    type: "lead",
    created_at: "2026-12-22T00:00:00Z",
    unread_count: 0,
    ...extra,
  }) as Conversation;

describe("discussionRecordLink", () => {
  it("links a lead chat to the lead", () => {
    expect(discussionRecordLink(chat({ discussion_deal_id: 101 }))).toEqual({
      noun: "lead",
      label: "View lead",
      to: "/deals/101/show",
    });
  });

  it("links a converted lead's chat to the project it became", () => {
    expect(
      discussionRecordLink(
        chat({
          type: "project",
          discussion_deal_id: 101,
          discussion_project_id: 7,
        }),
      ),
    ).toEqual({
      noun: "project",
      label: "View project",
      to: "/projects/7/show",
    });
  });

  it("has no link for an ordinary channel", () => {
    expect(discussionRecordLink(chat({ type: "channel" }))).toBeNull();
  });
});

describe("discussionSubject", () => {
  it("drops the Lead / Project prefix", () => {
    expect(discussionSubject(chat({ name: "Lead: Muhammad" }))).toBe(
      "Muhammad",
    );
    expect(discussionSubject(chat({ name: "Project: Legends Villa" }))).toBe(
      "Legends Villa",
    );
  });
});
