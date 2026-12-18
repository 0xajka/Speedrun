import { writtenHeadName } from "../course/term-variants.ts";
import { type DirectiveBuilder, offenders } from "./directive-context.ts";

const fix =
  (advice: string): DirectiveBuilder =>
  (issue) =>
    advice + offenders(issue);

const selectCase: DirectiveBuilder = (issue, lesson) => {
  const excluded = lesson.bannedLabels().map((name) => name.toLowerCase());
  const candidates = lesson
    .positiveLane()
    .filter((line) => {
      const key = line.toLowerCase();
      return excluded.every((name) => !key.includes(name));
    })
    .slice(0, 4);
  const choices = candidates.length ? `\nEligible assignments: ${candidates.join(" | ")}` : "";
  return [
    "Develop one qualifying case with a reason. If several qualify, keep the most diagnostic assigned anchor.",
    "Retain an authorized counterexample in the contrast. It is separate from the positive count.",
    "List every case actually named in the final metadata, including every named contrast partner.",
    issue.detail + offenders(issue) + choices,
  ].join(" ");
};

export const RULE_DIRECTIVES: Readonly<Record<string, DirectiveBuilder>> = {
  exampleCount: selectCase,
  dualName: fix(
    "Introduce the alternate label once alongside the primary name. Teach them as one idea, using the primary name thereafter.",
  ),
  genus: (result) =>
    `In the definition, identify the broader class once: ${result.evidence.join(" or ") || result.detail}. Leave its explanation for its own topic.`,
  paragraphBreaks: fix(
    "Only change paragraph breaks. Put a blank line after the definition and another after the demonstration. Keep the closing comparison or correction together.",
  ),
  independentClose: (issue, ctx) =>
    `Edit the closing paragraph only. Start its first sentence with ${writtenHeadName(ctx.term)} as the subject. Replace references to earlier scenes with explicit names. Preserve the assigned partner, decisive property and correction.${offenders(issue)}`,
  bannedExample: fix(
    "Delete the flagged names everywhere, even in contrasts. Restore any required demonstration using its permitted family assignment or an authorized positive case.",
  ),
  selfReferentialCase: fix(
    "Keep the same case and demonstrate the test that makes it qualify. Explain the observation or construction and its consequence. A repeated label proves nothing. Use a transformation only if permitted.",
  ),
  jargon: fix(
    "Omit internal course labels. Keep the explanation meaningful for someone who opened this clip alone.",
  ),
  readingLevel: (issue, ctx) =>
    `Reach reading grade ${ctx.fkMax} or lower. Break up long clauses and simplify connecting language. Keep the facts and technical labels. ${issue.detail}`,
  spokenForm: fix(
    "Expand abbreviations at first use and replace unsupported notation with unambiguous spoken words.",
  ),
  unspokenSymbols: (issue) =>
    `Use words a narrator can pronounce. Resolve slashes and parenthetical names to their spoken equivalents. ${issue.detail}`,
  upcomingTopics: fix(
    "Express unfamiliar terms from later lessons in everyday language. Current lesson vocabulary may stay. Avoid substituting other untaught terms.",
  ),
  length: ({ detail }) =>
    `Meet the limit by deleting filler and repeated explanations. Retain both the definition and the supporting reasoning. ${detail}`,
  marker: () =>
    'Append one final HTML comment in the form <!-- lea-cases {"examples":[]} -->. Populate the array with each spoken case label.',
};
