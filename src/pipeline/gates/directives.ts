import { LOCKED } from "../config.ts";
import { directSetupFeedback } from "./direct-instruction.ts";
import { type DirectiveBuilder, directiveContext, offenders } from "./directive-context.ts";
import { INTRO_DIRECTIVES } from "./directives-intro.ts";
import { JUDGE_DIRECTIVES } from "./directives-judges.ts";
import { RULE_DIRECTIVES } from "./directives-rules.ts";
import type { GateContext, GateResult } from "./types.ts";

const polish =
  (change: string): DirectiveBuilder =>
  (issue) =>
    `${change} Preserve the meaning. ${issue.detail}${offenders(issue)}`;

const HOUSE_DIRECTIVES: Readonly<Record<string, DirectiveBuilder>> = {
  houseSemicolon: polish("Use a conjunction or begin a new sentence where the semicolon appears."),
  houseDash: polish("Replace punctuation dashes with commas or sentence breaks."),
  houseViewerNarration: polish(
    "Describe the scene directly, without asking listeners to visualize it.",
  ),
  houseMostPeople: polish("State the idea without guessing how common a belief is."),
  houseContrastNegation: polish(
    "Lead with the affirmative explanation. Remove the denial and restatement.",
  ),
  houseSentenceLength: polish(
    `Keep each sentence to one idea and at most ${LOCKED.topicSentenceMaxWords} words.`,
  ),
  houseParagraphs: polish(
    "Change whitespace only. Place the two paragraph breaks at the section transitions.",
  ),
  houseWordCount: polish(
    "Protect the definition. Delete padding and repetitions to meet the limit.",
  ),
};

const ALL_DIRECTIVES: Readonly<Record<string, DirectiveBuilder>> = {
  coverage: (g) =>
    `Restore the missing objective and its qualifications from the plan. ${g.detail}`,
  instruction: (g) => `Model the complete reasoning before comparing cases. ${g.detail}`,
  relevance: (g) =>
    `Remove the identified tangent or repetition. Preserve the worked reasoning. ${g.detail}`,
  depth: (g) => `Teach the missing causal or deciding step explicitly. ${g.detail}`,
  directInstruction: (g) =>
    g.detail === directSetupFeedback
      ? directSetupFeedback
      : "Replace every question or request for an answer with a statement. Model the complete reasoning and result yourself. Leave practice to the separate assessment.",
  ...RULE_DIRECTIVES,
  ...INTRO_DIRECTIVES,
  ...JUDGE_DIRECTIVES,
  ...HOUSE_DIRECTIVES,
};

const fallbackDirective: DirectiveBuilder = (g) => `Review ${g.gate}. ${g.detail}${offenders(g)}`;

export function hasDirective(gate: string): boolean {
  return Object.hasOwn(ALL_DIRECTIVES, gate);
}

export function directiveFor(result: GateResult, ctx: GateContext): string {
  const builder = (hasDirective(result.gate) && ALL_DIRECTIVES[result.gate]) || fallbackDirective;
  return builder(result, directiveContext(ctx));
}
