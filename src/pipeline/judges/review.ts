export { toolFor as reviewTool } from "../atoms/records.ts";

import { bindInputs, readMessagePattern } from "../llm/prompt-file.ts";
import type { FencedText } from "../prompts/untrusted.ts";

type ReviewForm = "claims" | "case-selection" | "memory";

export function reviewPrompt(form: ReviewForm, data: Record<string, FencedText>) {
  const { system, inputPattern } = readMessagePattern(`review/${form}.md`);
  return { system, user: bindInputs(inputPattern, data, form) };
}
