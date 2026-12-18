import type { Tier } from "../course/tiers.ts";

const introductions: Record<Tier, string[]> = {
  category: [
    "Teach the category.",
    "Give the complete membership test before introducing a case.",
    "Use one subtype and show why it qualifies. Use a particular instance here only when expressly assigned to this category.",
  ],
  singleton: [
    "Teach this independent concept without assuming a prior orientation.",
    "Define it, then demonstrate why the assigned case qualifies. Omit a case if there is no suitable assignment.",
  ],
  leaf: [
    "Teach the specific type.",
    "Give its meaning first, then demonstrate the deciding feature on one assigned case.",
  ],
};

export function roleBlock(tier: Tier, planRole: string): string {
  const parts = [...introductions[tier], `Required close: ${planRole}`];
  if (tier === "category")
    parts.push(
      "Give a complete list only when the definition fixes every member. Leave open families uncounted.",
    );
  if (tier === "leaf")
    parts.push("Keep the assigned close even if its partner comes from another lesson or family.");
  return parts.join("\n");
}
