import { z } from "zod";

export const impact = z.enum(["low", "medium", "high"]);
export const concernFields = {
  explanation: z.string().trim().min(1).describe("State which lesson claim fails and why."),
  impact,
  excerpt: z.string().optional().describe("Shortest quotation that demonstrates this concern."),
};

export const reviewRationale = z.string().trim().min(1);
export const highestImpact = (concerns: readonly { impact: z.infer<typeof impact> }[]) =>
  concerns.some((issue) => issue.impact === "high")
    ? "high"
    : concerns.some((issue) => issue.impact === "medium")
      ? "medium"
      : "low";
