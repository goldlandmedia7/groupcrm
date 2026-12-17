import { describe, expect, it } from "vitest";
import { generateJoinCode, generateRoomName } from "./meetingCodes";

describe("generateJoinCode", () => {
  it("produces a prefixed 8-character code from the unambiguous alphabet", () => {
    expect(generateJoinCode("GL")).toMatch(
      /^GL-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/,
    );
  });

  it("does not repeat across many generations (not enumerable)", () => {
    const codes = new Set(
      Array.from({ length: 2000 }, () => generateJoinCode("AT")),
    );
    expect(codes.size).toBe(2000);
  });
});

describe("generateRoomName", () => {
  it("is independent of the join code and carries 128 random bits", () => {
    expect(generateRoomName("CV")).toMatch(/^CV-ROOM-[0-9a-f]{32}$/);
    expect(generateRoomName("CV")).not.toBe(generateRoomName("CV"));
  });
});
