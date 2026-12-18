import type { ScriptFormat } from "../config.ts";
import type { CellKind } from "../course/types.ts";
import { splitMetadata } from "../gates/parse-draft.ts";
import { readPrompt } from "../llm/prompt-file.ts";
import { completedText, InvalidModelReply } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";

export interface Tier1Verdict {
  fixDirective: string | null;
  wordCount: number;
  ceiling: number;
}

interface SurgicalEditInput {
  format?: ScriptFormat;
  grounded?: boolean;
  raw: string;
  fixes: string[];
  cap: number;
  kind: CellKind;
  model: string;
  term: string;
  tier1Check?: (raw: string) => Tier1Verdict;
}

const MAX_EDIT_PASSES = 4;

function editorMaxTokens(kind: CellKind, model: string): number {
  if (kind === "lesson") return 3000;
  return model.includes("sonnet-5") ? 2400 : 1200;
}

function fencedDraft(raw: string) {
  const { speech, body } = splitMetadata(raw);
  const content = body ? `${speech}lea-cases ${body}` : raw;
  return wrapUntrusted("lesson-text", content);
}

export function editorUser(
  raw: string,
  fixes: string[],
  cap: number,
  format?: ScriptFormat,
): string {
  const instructions = fixes.map((fix) => `- ${fix}`).join("\n");
  const task = promptText`Make only these edits. Limit speech to ${cap} words and reconcile the case list.`;
  if (format === "short-video") return ["SCRIPT:", raw, "", task, instructions].join("\n");
  return promptText`SCRIPT:\n${fencedDraft(raw)}\n\n${task}\n${wrapUntrusted("lesson-text", instructions)}`;
}

function lengthFollowUpUser(
  raw: string,
  verdict: Tier1Verdict,
  input: SurgicalEditInput,
): string | null {
  const { wordCount, ceiling, fixDirective } = verdict;
  if (!fixDirective || wordCount <= ceiling) return null;
  const target = promptText`Counted ${wordCount} words. Remove at least ${wordCount - ceiling} to meet the limit of ${ceiling}.`;
  const instruction = promptText`Shorter is acceptable. Remove repeated ideas first. Retain the definition, demonstrated reasoning, opening and conclusion.`;
  if (input.format === "short-video") {
    return [
      `Subject: ${input.term}`,
      target,
      instruction,
      fixDirective,
      "",
      "Revise this version:",
      raw,
    ].join("\n");
  }
  return promptText`Subject:
${wrapUntrusted("lesson-text", input.term)}
${target}
${instruction}
${wrapUntrusted("lesson-text", fixDirective)}

Revise this version:
${fencedDraft(raw)}`;
}

function stripFences(text: string) {
  const fence = "`".repeat(3);
  const content = text.startsWith(fence) ? text.slice(3).replace(/^[a-z]*/i, "") : text;
  const clean = content.trimEnd();
  return (clean.endsWith(fence) ? clean.slice(0, -3) : clean).trim();
}

async function editPass(llm: ModelRunner, input: SurgicalEditInput, user: string): Promise<string> {
  const maxTokens = editorMaxTokens(input.kind, input.model);
  const scriptType =
    input.format === "short-video" && !input.grounded ? "short review" : "teaching";
  const request = {
    agent: "surgicalEditor" as const,
    model: input.model,
    system: readPrompt("editor/remediate-system.md").replace("[[lessonKind]]", scriptType),
    user,
    maxTokens,
    cacheSystem: true,
    label: "surgical edit",
  };
  const text = stripFences(completedText(await llm(request), request));
  if (!text) throw new InvalidModelReply("surgical edit: empty script");
  return text;
}

export async function revisePassage(llm: ModelRunner, input: SurgicalEditInput): Promise<string> {
  let text = await editPass(
    llm,
    input,
    editorUser(input.raw, input.fixes, input.cap, input.format),
  );
  for (let pass = 1; pass < MAX_EDIT_PASSES && input.tier1Check; pass++) {
    const followUp = lengthFollowUpUser(text, input.tier1Check(text), input);
    if (followUp === null) break;
    text = await editPass(llm, input, followUp);
  }
  return text;
}
