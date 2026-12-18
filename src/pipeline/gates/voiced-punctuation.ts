import { gateResult } from "./gate-result.ts";

const symbols = new Set("{}[]()/\\&=+<>#*_~^|");

export function checkSpokenSymbols(text: string) {
  const flagged = new Set<string>();
  for (const segment of text.split(/<!--.*?-->/s)) {
    for (const glyph of segment) if (symbols.has(glyph)) flagged.add(glyph);
  }
  const literal = /\bslash\b(?![\s-]+and[\s-]+burn\b)/i.test(text);
  const clear = !literal && !flagged.size;
  const message = clear
    ? "Narration is ready to pronounce."
    : `Spell out these marks in speech: ${[...flagged, ...(literal ? ["slash"] : [])].join(" ")}.`;
  return gateResult("unspokenSymbols", clear, message, Array.from(flagged));
}
