import { z } from "zod";
import type { CellKind } from "../course/types.ts";
import { countWords, paragraphsOf, spokenTextOnly } from "../gates/text.ts";
import type { GateResult } from "../gates/types.ts";
import { readReply } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";

interface ClarityInput {
  model: string;
  kind: CellKind;
  script: string;
  modeling?: "declarative" | undefined;
}

const explanation = z
  .string()
  .trim()
  .max(800)
  .refine((text) => countWords(text) > 1, "Explain the step in a sentence.");

const reply = z.strictObject({
  example: explanation.nullable(),
  checks: z
    .array(
      z.strictObject({
        paragraph: z.number().int().positive(),
        pass: z.boolean(),
        evidence: z.string().min(1),
        reason: explanation,
      }),
    )
    .min(1),
});

const application = z.strictObject({
  change: explanation,
  prediction: explanation,
  basis: explanation,
});
const testedReply = reply.extend({ transfer: application.nullable() });

function transferEvidence(result: z.infer<typeof application>, paragraphs: string[]) {
  const { change, prediction, basis } = result;
  if (!paragraphs[2]?.includes(basis))
    throw new Error("Quote the deciding words from the closing paragraph exactly");
  if (
    prediction === change ||
    [change, prediction].some((sentence) => paragraphs.some((p) => p.includes(sentence)))
  )
    throw new Error("Supply a changed case and its consequence, without copying the narration");
  return `Changed case: ${change} Prediction: ${prediction} Closing rule: ${JSON.stringify(basis)}`;
}

function clarityGate(
  text: string,
  kind: CellKind,
  paragraphs: string[],
  testTransfer: boolean,
): GateResult {
  const data = JSON.parse(text);
  const { checks, example, transfer } = testTransfer
    ? testedReply.parse(data)
    : { ...reply.parse(data), transfer: undefined };
  if (checks.length !== paragraphs.length)
    throw new Error("Expected one clarity check per spoken paragraph");
  for (const [index, check] of checks.entries()) {
    if (check.paragraph !== index + 1 || check.evidence !== paragraphs[index])
      throw new Error(`Expected a verbatim quote of paragraph ${index + 1}`);
  }
  const failures = checks.filter((check) => !check.pass);
  if (kind === "topic" && !failures.length && example === null)
    throw new Error("A passing topic requires a listener's retelling of the application");
  if (kind === "lesson" && example !== null)
    throw new Error("An intro review must omit the worked example");
  const evidence = checks.map(
    (c) =>
      `Paragraph ${c.paragraph} [${c.pass ? "pass" : "fail"}] ${JSON.stringify(c.evidence)} ${c.reason}`,
  );
  if (example) evidence.push(`Listener's retelling: ${example}`);
  if (transfer) evidence.push(transferEvidence(transfer, paragraphs));
  const needsRule = transfer === null;
  const issues = failures.map((c) => `Paragraph ${c.paragraph}: ${c.reason}`);
  if (needsRule && !issues.length)
    issues.push(
      "Paragraph 3: State the deciding rule so a listener can predict the result for a changed case using only the words heard.",
    );
  return {
    gate: "clarity",
    pass: !issues.length,
    detail: issues.length
      ? issues.join("\n")
      : "A novice could follow every step on first hearing.",
    evidence,
  };
}

export function reviewClarity(llm: ModelRunner, { model, kind, script, modeling }: ClarityInput) {
  const spoken = spokenTextOnly(script);
  const paragraphs = paragraphsOf(spoken);
  const testTransfer = kind === "topic" && modeling === "declarative";
  const field = testTransfer
    ? '"transfer":{"change":"one changed given","prediction":"result and why","basis":"exact phrase from paragraph 3"},'
    : "";
  return readReply(
    llm,
    {
      agent: "scriptJudge",
      model,
      label: "clarity review",
      system: [
        `Listen once as a novice to this ${kind === "lesson" ? "intro" : "topic"}.`,
        "Use only the words heard up to each point. Assume no visuals, course context, subject knowledge or replay. Never supply what the writer might have meant.",
        "Follow every sentence in order. Fail the paragraph where you first need to guess a pronoun's referent, a term's meaning, who is acting, what changed, or why one step follows from another. Reject a gap even if a later sentence resolves it.",
        kind === "lesson"
          ? "Describe how the ideas connect and how to tell them apart. An intro needs no worked example. Set example to null."
          : "Retell the actual example or demonstration in your own words. Identify the starting situation, each action or operation, its result and exactly why that result illustrates the stated idea. Fail if a detail is missing, two readings fit, the example illustrates a different idea or the script only names an example. If you cannot reconstruct it, set example to null and fail the paragraph that should explain it.",
        ...(testTransfer
          ? [
              "After listening, change one decisive detail of the demonstration. Predict what follows in that changed case using only the spoken rule. Give a different case or result in fresh language, even when only a limit on what can be concluded is justified. Quote the deciding phrase from paragraph 3 verbatim as basis. If the rule cannot be applied, set transfer to null, fail the unclear paragraph and explain the missing step. Each field needs at least two words and at most 800 characters.",
            ]
          : []),
        `Return only JSON matching {"example":${kind === "lesson" ? "null" : '"what happened and why"'},${field}"checks":[{"paragraph":1,"pass":true,"evidence":"entire paragraph verbatim","reason":"what I understood and how it follows"}]}.`,
        "Use one check per blank-line-separated paragraph in order, starting at 1. Quote every paragraph in full, including punctuation. On failure identify the confusing words, explain the missing link and describe the clarification needed at that point. Limit each reason and retelling to 800 characters.",
      ].join("\n"),
      user: promptText`SCRIPT
${wrapUntrusted("lesson-text", spoken)}`,
      maxTokens: Math.min(16000, 512 + 400 * paragraphs.length + (testTransfer ? 512 : 0)),
      cacheSystem: true,
    },
    (text) => clarityGate(text, kind, paragraphs, testTransfer),
  );
}
