import { describe, it, expect } from "vitest";

// Test that meeting components can be imported without errors
describe("Meeting component imports", () => {
  it("MeetingsPage can be imported", async () => {
    const mod = await import("./MeetingsPage");
    expect(mod.MeetingsPage).toBeDefined();
  });

  it("MeetingDetail can be imported", async () => {
    const mod = await import("./MeetingDetail");
    expect(mod.MeetingDetail).toBeDefined();
  });

  it("MeetingPanel can be imported", async () => {
    const mod = await import("./MeetingPanel");
    expect(mod.MeetingPanel).toBeDefined();
  });

  it("livekitService can be imported", async () => {
    const mod = await import("./livekitService");
    expect(mod.fetchMeetingLiveKitToken).toBeDefined();
    expect(mod.submitGuestJoinRequest).toBeDefined();
  });
});
