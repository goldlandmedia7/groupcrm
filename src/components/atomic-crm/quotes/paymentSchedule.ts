/**
 * Payment schedule rules, the same as the database (crm_quotations_prepare):
 * fixed amounts come first; percentage milestones split what remains and
 * must add up to 100%. A schedule of fixed amounts only must equal the total.
 */

export type MilestoneType = "percentage" | "fixed";

export interface MilestoneInput {
  type?: MilestoneType;
  percentage?: number | string;
  fixed_amount?: number | string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isFixed = (m: MilestoneInput) => m.type === "fixed";

export interface ScheduleSummary {
  fixedTotal: number;
  percentTotal: number;
  percentCount: number;
  /** What the percentage milestones share. */
  remainder: number;
  amounts: number[];
}

export const summarizeSchedule = (
  milestones: readonly MilestoneInput[],
  total: number,
): ScheduleSummary => {
  const fixedTotal = round2(
    milestones
      .filter(isFixed)
      .reduce((sum, m) => sum + round2(num(m.fixed_amount)), 0),
  );
  const percentMilestones = milestones.filter((m) => !isFixed(m));
  const percentTotal = round2(
    percentMilestones.reduce((sum, m) => sum + num(m.percentage), 0),
  );
  const remainder = round2(total - fixedTotal);
  const amounts = milestones.map((m) =>
    isFixed(m)
      ? round2(num(m.fixed_amount))
      : round2((remainder * num(m.percentage)) / 100),
  );
  return {
    fixedTotal,
    percentTotal,
    percentCount: percentMilestones.length,
    remainder,
    amounts,
  };
};

/** Why the schedule cannot be saved, or null when it is fine. */
export const scheduleProblem = (
  milestones: readonly MilestoneInput[],
  total: number,
): string | null => {
  if (milestones.length === 0) return null;
  const s = summarizeSchedule(milestones, total);
  if (s.fixedTotal > round2(total)) {
    return "Fixed amounts add up to more than the total.";
  }
  if (s.percentCount > 0 && s.percentTotal !== 100) {
    return `Percentages add up to ${s.percentTotal}%; they must make 100%.`;
  }
  if (s.percentCount === 0 && s.fixedTotal !== round2(total)) {
    return "Fixed amounts must add up to the total.";
  }
  return null;
};
