import { describe, expect, it } from "vitest";
import { applyReaction } from "./reactionTypes";

const likes = [{ emoji: "like", count: 2, users: ["a", "b"] }];

describe("applyReaction", () => {
  it("adds to the count, and a second tap takes it back", () => {
    const added = applyReaction(likes, "like", "me");
    expect(added).toEqual([
      { emoji: "like", count: 3, users: ["a", "b", "me"] },
    ]);
    expect(applyReaction(added, "like", "me")).toEqual(likes);
  });

  it("removes a reaction nobody holds any more", () => {
    const mine = [{ emoji: "love", count: 1, users: ["me"] }];
    expect(applyReaction(mine, "love", "me")).toEqual([]);
  });

  it("keeps different reactions apart", () => {
    expect(applyReaction(likes, "star", "a")).toEqual([
      ...likes,
      { emoji: "star", count: 1, users: ["a"] },
    ]);
  });
});
