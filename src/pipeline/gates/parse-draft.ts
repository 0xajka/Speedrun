import { z } from "zod";
import { countWords } from "./text.ts";
import type { Draft } from "./types.ts";

const caseRecord = z.strictObject({ examples: z.string().array() });

export function splitMetadata(text: string) {
  const trimmed = text.trimEnd();
  if (trimmed.endsWith("-->")) {
    for (const opening of trimmed.matchAll(/<!--\s*lea-cases\s*(?=\{)/g)) {
      const body = trimmed
        .substring(opening.index + opening[0].length, trimmed.length - 3)
        .trimEnd();
      if (body.endsWith("}")) return { speech: trimmed.slice(0, opening.index), body };
    }
  }
  return { speech: text, body: null };
}

function labels(body: string | null) {
  if (!body) return;
  try {
    const result = caseRecord.safeParse(JSON.parse(body));
    return result.data?.examples;
  } catch {
    return;
  }
}

export function parseDraft(raw: string): Draft {
  const { speech, body } = splitMetadata(raw);
  const script = speech.trim();
  const cases = labels(body);
  return {
    script,
    wordCount: countWords(script),
    validCaseList: !!script && cases !== undefined,
    examples: cases ?? [],
  };
}
