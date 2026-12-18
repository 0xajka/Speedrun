import { LOCKED } from "../config.ts";
import { type DirectiveBuilder, offenders } from "./directive-context.ts";

const contentRepair: DirectiveBuilder = (issue, context) => {
  const findings = issue.evidence.length ? issue.evidence.join(" | ") : issue.detail;
  const request = `Limit changes to these missing teaching moves: ${findings}`;
  if (context.kind === "lesson")
    return [
      request,
      "Give the unifying idea one sentence, two at most. Give each assigned member one short sentence of meaning.",
      "Distinguish them in at most two sentences. Conclude with one sentence linking them to the idea.",
      "Keep the vocabulary at the assigned level. Omit concrete examples, extra facts and subtypes. Add a final correction only if required.",
    ].join("\n");
  const close = context.conclusionPlan();
  return [
    request,
    "Respect the allocation below. For a category, demonstrate why one assigned member belongs. For an individual concept, demonstrate its own positive case.",
    close
      ? `The closing plan takes priority over comparison suggestions, even across lessons:\n${close}`
      : "Use the authorized comparison direction. Show both sides of a sibling distinction, or reject a near case on a stable defining feature. Where permitted, distinguish a narrower class inside a wider one without denying inclusion, or show exactly why a boundary case fails. A change of viewpoint cannot establish the difference.",
    "Give an unfamiliar partner one brief identifying clause. Reserve its full explanation for its own clip.",
    context.familyMap(),
  ].join("\n\n");
};

const simplify: DirectiveBuilder = (issue, context) => {
  const task =
    context.kind === "lesson"
      ? "Present the roster as a single organized idea. Keep every member. Shorten each gloss and drop incidental facts or side trips."
      : `Reduce the number of new ideas the listener has to combine to ${LOCKED.maxNovelElements}. Shorten an unfamiliar comparison to a clause and condense any required list without losing members. A fourth idea may be an authorized related contrast if the entire narration fits in 75 words. Defer any incidental detail.`;
  return task + offenders(issue);
};

export const JUDGE_DIRECTIVES: Readonly<Record<string, DirectiveBuilder>> = {
  workingMemory: simplify,
  elements: contentRepair,
  accuracy: (issue) =>
    `Correct only the disputed claims against the supplied evidence. Retain the assigned case and partner unless one is at fault. ${issue.detail}${offenders(issue)}`,
  factual: (issue) =>
    `Restore the required facts with their qualifications. ${issue.detail}${offenders(issue)}`,
};
