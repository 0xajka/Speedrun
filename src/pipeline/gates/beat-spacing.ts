import { gateResult } from "./gate-result.ts";
import { paragraphsOf } from "./text.ts";

export const TOPIC_BEATS = 3;

export function checkParagraphBreaks(narration: string) {
  const total = paragraphsOf(narration).length;
  const valid = total === TOPIC_BEATS;
  const summary = valid
    ? "Separate paragraphs for the idea, demonstration and close."
    : `Found ${total} paragraphs. Use a blank line at both cuts so each of the three sections can be played separately.`;
  return gateResult("paragraphBreaks", valid, summary);
}
