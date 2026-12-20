import { describe, expect, it } from "vitest";

import { getMobilePageTitle, isNestedRoute } from "./mobileNavItems";

describe("getMobilePageTitle", () => {
  it("names a module from its list and detail routes", () => {
    expect(getMobilePageTitle("/quotes")).toBe("Quotes");
    expect(getMobilePageTitle("/projects/12/show")).toBe("Projects");
  });

  it("calls the deals pages Leads, as the rest of the app does", () => {
    expect(getMobilePageTitle("/deals")).toBe("Leads");
    expect(getMobilePageTitle("/deals/4/show")).toBe("Leads");
  });

  it("names account pages that are not modules", () => {
    expect(getMobilePageTitle("/profile")).toBe("Profile");
    expect(getMobilePageTitle("/users-access")).toBe("Users & access");
  });

  it("does not mistake a route that only shares a prefix", () => {
    expect(getMobilePageTitle("/feedback")).toBeUndefined();
    expect(getMobilePageTitle("/")).toBe("Dashboard");
  });
});

describe("isNestedRoute", () => {
  it("is true only below a section root", () => {
    expect(isNestedRoute("/projects")).toBe(false);
    expect(isNestedRoute("/")).toBe(false);
    expect(isNestedRoute("/projects/3/show")).toBe(true);
  });
});
