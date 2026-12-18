import { cleanUntrusted } from "../prompts/untrusted.ts";
import type { LibraryPassage } from "./library.ts";
import { passageBlock } from "./packet.ts";
import { PromptBlock } from "./prompt.ts";

export const SOURCE_BATCH_BYTES = 512 * 1024;

function* blocks(passage: LibraryPassage): Generator<PromptBlock> {
  const block = passageBlock(passage);
  if (Buffer.byteLength(block.text) <= SOURCE_BATCH_BYTES) {
    yield block;
    return;
  }
  const letters = Array.from(cleanUntrusted(passage.text).text);
  if (letters.length < 2) throw new Error("sourceBatches: passage header exceeds the budget");
  const middle = Math.floor(letters.length / 2);
  yield* blocks({ ...passage, text: letters.slice(0, middle).join("") });
  yield* blocks({ ...passage, text: letters.slice(middle).join("") });
}

export function* sourceBatches(passages: readonly LibraryPassage[]) {
  let parts: PromptBlock[] = [];
  let labels = new Set<string>();
  let bytes = 0;
  for (const passage of passages) {
    for (const block of blocks(passage)) {
      const size = Buffer.byteLength(block.text);
      if (parts.length > 0 && bytes + 2 + size > SOURCE_BATCH_BYTES) {
        yield { text: PromptBlock.join(parts, "\n\n"), labels };
        parts = [];
        labels = new Set();
        bytes = 0;
      }
      bytes += size + (parts.length === 0 ? 0 : 2);
      labels.add(passage.label);
      parts.push(block);
    }
  }
  if (parts.length > 0) yield { text: PromptBlock.join(parts, "\n\n"), labels };
}
