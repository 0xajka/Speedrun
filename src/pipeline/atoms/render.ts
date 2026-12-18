import type { AtomBrief, Objective } from "./library.ts";
import { PromptBlock, prompt } from "./prompt.ts";

const list = (items: readonly string[]) => (items.length === 0 ? "none given" : items.join("; "));

export function briefBlock(brief: AtomBrief) {
  const context = prompt`Goal: ${brief.goal}
Goal kind: ${brief.goalKind ?? "not set"}
Audience: ${brief.audience ?? "not set"}
Depth: ${brief.depth ?? "not set"}
In scope: ${list(brief.inScope)}
Out of scope: ${list(brief.outOfScope)}`;
  if (!brief.teachPrerequisites) return context;
  return prompt`${context}
Assume no technical background. The outline includes required foundations from other subjects. Cover each with direct evidence and a separate, testable teaching claim. Define a term before using it to explain a mechanism. Keep prerequisites distinct from the ideas they enable.`;
}

export function objectivesBlock(objectives: readonly Objective[]) {
  if (objectives.length === 0) return prompt`No outline was given.`;
  return PromptBlock.join(
    objectives.map(
      (item) => prompt`${PromptBlock.reference(item.label)}. ${item.name}
Unit: ${item.unit}`,
    ),
    "\n",
  );
}

export const topicBlock = (topic: { name: string; learnerCan: string; type: string }) =>
  prompt`Topic: ${topic.name}
The learner can: ${topic.learnerCan}
Topic type: ${topic.type}`;
