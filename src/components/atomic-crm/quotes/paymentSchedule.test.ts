import { describe, expect, it } from "vitest";
import { scheduleProblem, summarizeSchedule } from "./paymentSchedule";

describe("payment schedule", () => {
  it("splits the total by percentage, as on GLE-412 (50/50 of AED 37,275)", () => {
    const milestones = [{ percentage: 50 }, { percentage: 50 }];
    expect(summarizeSchedule(milestones, 37275).amounts).toEqual([
      18637.5, 18637.5,
    ]);
    expect(scheduleProblem(milestones, 37275)).toBeNull();
  });

  it("refuses percentages that do not make 100%", () => {
    expect(
      scheduleProblem([{ percentage: 60 }, { percentage: 30 }], 1000),
    ).toBe("Percentages add up to 90%; they must make 100%.");
  });

  it("takes fixed amounts first and splits the rest by percentage", () => {
    const milestones = [
      { type: "fixed" as const, fixed_amount: 5000 },
      { percentage: 50 },
      { percentage: 50 },
    ];
    expect(summarizeSchedule(milestones, 37275).amounts).toEqual([
      5000, 16137.5, 16137.5,
    ]);
    expect(scheduleProblem(milestones, 37275)).toBeNull();
  });

  it("needs fixed-only schedules to equal the total and never exceed it", () => {
    const fixed = (amount: number) => ({
      type: "fixed" as const,
      fixed_amount: amount,
    });
    expect(scheduleProblem([fixed(600), fixed(400)], 1000)).toBeNull();
    expect(scheduleProblem([fixed(600)], 1000)).toBe(
      "Fixed amounts must add up to the total.",
    );
    expect(scheduleProblem([fixed(1200), { percentage: 100 }], 1000)).toBe(
      "Fixed amounts add up to more than the total.",
    );
  });

  it("accepts no schedule at all", () => {
    expect(scheduleProblem([], 1000)).toBeNull();
  });
});
