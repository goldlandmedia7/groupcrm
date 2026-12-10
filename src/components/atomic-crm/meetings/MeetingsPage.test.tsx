import { describe, it, expect } from "vitest";

// Test that meeting components can be imported without errors
describe("Meeting component imports", () => {
  it("MeetingsPage can be imported", () => {
    import("./MeetingsPage").then((mod) => {
      expect(mod.MeetingsPage).toBeDefined();
    });
  });

  it("MeetingDetail can be imported", () => {
    import("./MeetingDetail").then((mod) => {
      expect(mod.MeetingDetail).toBeDefined();
    });
  });

  it("MeetingPanel can be imported", () => {
    import("./MeetingPanel").then((mod) => {
      expect(mod.MeetingPanel).toBeDefined();
    });
  });

  it("livekitService can be imported", () => {
    import("./livekitService").then((mod) => {
      expect(mod.isLiveKitConfigured).toBeDefined();
      expect(meetingsService.fetchMeetingLiveKitToken).toBeDefined();
    });
  });
});
