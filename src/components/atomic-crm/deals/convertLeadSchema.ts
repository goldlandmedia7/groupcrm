import { z } from "zod";
import {
  amount,
  dateOnly,
  optionalText,
  requiredText,
  todayInput,
} from "../misc/validation/fields";

export const convertLeadSchema = (today = todayInput()) =>
  z.object({
    contractValue: amount("Contract value"),
    targetDate: dateOnly("Target completion date").refine(
      (value) => value >= today,
      "Target completion cannot be in the past",
    ),
    engineerId: z.string(),
    siteLocation: requiredText("Site location", 200),
    scope: optionalText("Scope", 4000),
  });
