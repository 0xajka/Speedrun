import type { ScriptFormat } from "../config.ts";
import { topicOf } from "../course/cells.ts";
import { spokenName } from "../course/term-variants.ts";
import { lessonIdOf } from "../course/topic-id.ts";
import type { ClosingTask, Course, CourseTopic } from "../course/types.ts";
import { suppliedLimit } from "./assessment/limit.ts";

type Field = (raw: string) => string;
export interface ConclusionPlan {
  mode: ClosingTask["mode"];
  role: string;
  compareWith: string | null;
  partnerTerm: string | null;
  comparisonLabel: string | null;
  mistakenBelief: string | null;
  directive: string;
}

function pronunciation(name: string, field: Field) {
  if (!/[()/]/.test(name)) return [];
  const names = spokenName(name);
  const lines = [
    `Pronounce the name as “${field(names.primary)}”. Omit written separators and parentheses.`,
  ];
  if (names.others.length)
    lines.push(`Introduce aliases once: ${names.others.map(field).join(", ")}.`);
  return lines;
}

function comparison(other: CourseTopic, target: CourseTopic, feature: string, field: Field) {
  const partner = field(spokenName(other.term).primary);
  const cross = lessonIdOf(target.id) !== lessonIdOf(other.id);
  const role = `Distinguish the subject from ${partner} on one shared dimension.`;
  const instructions = [
    role,
    "Give each side one clause. Identify the exact property that changes the decision.",
  ];
  if (other.definition) instructions.push(`Partner reference: ${field(other.definition)}`);
  if (feature) instructions.push(`Deciding property: ${field(feature)}`);
  if (cross)
    instructions.push(
      "This outside partner is authorized for comparison only. Stop after its brief gloss.",
    );
  return { role, instructions, other };
}

function describeConclusion(
  course: Course,
  target: CourseTopic,
  format: ScriptFormat,
  field: Field,
) {
  const plan = target.closing;
  switch (plan.mode) {
    case "contrast":
      return comparison(topicOf(course, plan.compareWith), target, plan.decidingProperty, field);
    case "misrule":
      return {
        role: "Replace the assigned mistake with the correct rule and justify it.",
        instructions: [
          "Use one sentence or two to identify the mistaken inference in a learner’s words, correct it immediately and give the reason.",
          `Misconception to resolve: ${field(plan.mistakenBelief)}`,
        ],
        other: null,
      };
    case "bound": {
      const unspecified = format === "course" && suppliedLimit(target) === null;
      return {
        role: unspecified
          ? "State the inference the evidence allows."
          : "Identify the condition that limits the claim.",
        instructions: unspecified
          ? [
              "No limiting case was supplied. State the supported scope without inventing an exception or speaking placeholder text.",
            ]
          : [
              "Identify the limit of this rule. Use two sentences or fewer. Skip comparisons with other concepts.",
              `- Limit to demonstrate: ${field(plan.scopeLimit)}`,
            ],
        other: null,
      };
    }
  }
}

export function planConclusion(
  course: Course,
  topicId: string,
  format: ScriptFormat = "course",
  field: Field = String,
): ConclusionPlan {
  const topic = topicOf(course, topicId);
  const { other, instructions, role } = describeConclusion(course, topic, format, field);
  const { closing } = topic;
  const directive = [
    `Closing assignment (${closing.mode})`,
    ...instructions,
    "This choice governs the close. A case from another assignment can illustrate the chosen partner only.",
    ...pronunciation(topic.term, field),
    "State the distinction directly without referring to what a learner saw or will see.",
  ].join("\n");
  return {
    directive,
    role,
    comparisonLabel: other?.term ?? null,
    compareWith: other?.id ?? null,
    partnerTerm: other ? spokenName(other.term).primary : null,
    mode: closing.mode,
    mistakenBelief: closing.mode === "misrule" ? closing.mistakenBelief : null,
  };
}

export function permittedTermsForClose(course: Course, topicId: string): string[] {
  const { comparisonLabel, partnerTerm } = planConclusion(course, topicId);
  return [comparisonLabel, partnerTerm].flatMap((name) => name || []);
}
