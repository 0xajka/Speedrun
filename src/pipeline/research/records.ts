import { z } from "zod";

import { searchQuery } from "./query.ts";

const text = z.string().trim().min(1);

const EVIDENCE_KINDS = ["structure", "content", "assessment", "misconception"] as const;
const GRADED_TIERS = ["1", "2", "3", "4", "none"] as const;

export const planRecord = z.object({
  questions: z.array(
    z.object({ objective: text, question: text, evidenceKind: z.enum(EVIDENCE_KINDS) }),
  ),
});

export const queriesRecord = z.object({ queries: z.array(searchQuery).min(1) });

export const pickRecord = z.object({ keep: z.array(text) });

export const gradeRecord = z.object({
  tier: z.enum(GRADED_TIERS),
  relevant: z.boolean(),
  reason: text,
});

export type PlanRecord = z.infer<typeof planRecord>;
export type PickRecord = z.infer<typeof pickRecord>;
export type GradeRecord = z.infer<typeof gradeRecord>;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
