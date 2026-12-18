import { z } from "zod";
import { optionalText, requiredText } from "../misc/validation/fields";

export const POST_TYPES = [
  "announcement",
  "appreciation",
  "milestone",
  "deal",
] as const;

export const BADGES = [
  "star_performer",
  "fast_approvals",
  "deal_closer",
  "safety_champion",
  "client_delight",
] as const;

export const postSchema = z
  .object({
    tenantId: z.coerce.number().int().min(1, "Choose the company").max(3),
    type: z.enum(POST_TYPES),
    title: optionalText("Title", 200),
    content: requiredText("Message", 5000),
    badge: z.enum(BADGES),
    recipientName: optionalText("Colleague", 120),
  })
  .refine((post) => post.type !== "appreciation" || post.recipientName, {
    path: ["recipientName"],
    message: "Choose the colleague you are recognising",
  });

export const commentSchema = requiredText("Comment", 1000);
