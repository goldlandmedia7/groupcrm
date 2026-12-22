import { describe, expect, it } from "vitest";
import { leadNameMap, quoteSubject } from "./quoteSubject";

const leads = leadNameMap([{ id: 101, name: "Muhammad - villa fit-out" }]);

describe("quoteSubject", () => {
  it("shows the lead a quote was sent to, with a link to it", () => {
    expect(quoteSubject({ deal_id: 101 }, leads)).toEqual({
      label: "Lead",
      name: "Muhammad - villa fit-out",
      to: "/deals/101/show",
    });
  });

  it("still names a lead it cannot load", () => {
    expect(quoteSubject({ deal_id: 7 }, leads)?.name).toBe("Lead #7");
  });

  it("keeps showing the project of an older quote", () => {
    expect(
      quoteSubject({ project_id: 3, project_name: "The Legends" }, leads),
    ).toEqual({
      label: "Project",
      name: "The Legends",
      to: "/projects/3/show",
    });
  });

  it("has no subject when neither is set", () => {
    expect(quoteSubject({}, leads)).toBeNull();
  });
});
