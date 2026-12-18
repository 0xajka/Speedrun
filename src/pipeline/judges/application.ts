import { z } from "zod";
import { countWords, paragraphsOf } from "../gates/text.ts";

const phrase = z.string().trim().min(1).max(600);

const statement = phrase.refine((text) => countWords(text) > 1, "Provide a complete thought");

export const applications = z.array(
  z.strictObject({
    id: phrase,
    rule: statement.nullable(),
    change: statement.nullable(),
    prediction: statement.nullable(),
  }),
);

export const applicationPrompt = [
  'Return only {"checks":[{"id":"objective ID","pass":true,"evidence":"entire paragraph verbatim","reason":"specific rationale"}],"applications":[{"id":"source ID","rule":"verbatim rule from the narration","change":"changed case","prediction":"what follows and why"}]}.',
  "Include exactly one application for every ID in the plan’s applicationIds list.",
  "Try a different setting, value or condition. Remove the story. Would a beginner know what happens and why? Quote the shortest complete rule the listener can apply. A single example, a label or a restatement of a number does not teach a general relationship. Require the direction, conditions and exceptions supplied by that source. For a particular fact, use the principle it illustrates without extending that fact to other cases.",
  "Only use the script. If a link is missing, fail the corresponding check, say which general statement needs to be taught, and use null for the unavailable fields. Do not supply missing knowledge in the prediction.",
].join("\n");

export function checkApplications(
  rows: z.infer<typeof applications>,
  targets: readonly string[],
  script: string,
) {
  const pending = new Set(targets);
  const paragraphs = paragraphsOf(script);
  const checks = rows.map(({ id, rule, change, prediction }) => {
    if (!pending.delete(id)) throw new Error(`Unknown or duplicate application ${id}`);
    if (rule && !paragraphs.some((p) => p.includes(rule)))
      throw new Error(`Expected an exact rule from the script for ${id}`);
    if (
      change &&
      prediction &&
      (change === prediction ||
        [change, prediction].some((sentence) => paragraphs.some((p) => p.includes(sentence))))
    )
      throw new Error(`Expected a new case and prediction for ${id}`);
    const pass = !!(rule && change && prediction);
    const reason = pass
      ? `${change} → ${prediction}`
      : "State the applicable rule and its conditions so the example can be solved with different givens.";
    return { id: `application ${id}`, evidence: rule, pass, reason };
  });
  if (pending.size) throw new Error(`Missing applications ${[...pending].join(", ")}`);
  return checks;
}
