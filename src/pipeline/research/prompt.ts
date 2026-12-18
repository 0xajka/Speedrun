import { type AgentCall, askAgent } from "../atoms/ask.ts";
import type { Metered } from "../atoms/deps.ts";
import {
  type FencedText,
  type UntrustedKind,
  wrapUntrusted as wrap,
} from "../prompts/untrusted.ts";
import { ladderBlock } from "./ladder.ts";

export function wrapUntrusted(kind: UntrustedKind, value: string): FencedText {
  return `\n${wrap(kind, value)}` as FencedText;
}

export function askResearch<T>(
  meter: Metered,
  call: Omit<AgentCall<T>, "values" | "promptFolder"> & { values: Record<string, FencedText> },
) {
  const values: Record<string, FencedText> = { ...call.values };
  if (call.agent === "sourceGrader") values.LADDER = ladderBlock() as FencedText;
  return askAgent(meter, { ...call, values, promptFolder: "research" });
}

export const webSearchPrompt = (query: FencedText) =>
  `Search the web for the public course terms in the following block.\n${query}`;
