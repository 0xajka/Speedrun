import type { DiagramSymbol } from "./diagram-symbol-schema.ts";
import { fitLine } from "./layout.ts";

interface Terms {
  terms: readonly string[];
  joined?: boolean | undefined;
  symbol?: DiagramSymbol | undefined;
}

export function diagramType({ terms, joined, symbol }: Terms, paired: boolean) {
  const limit = paired ? 504 : 1100;
  const gap = joined ? 0 : paired ? 18 : 28;
  const width = limit - gap * (terms.length - 1);
  const size = fitLine(terms.join(""), width, paired && symbol ? 68 : 112).size;
  const words = terms.map((term) => fitLine(term, width, size));
  return {
    size,
    words,
    gap,
    width: words.reduce((sum, t) => sum + t.width, 0) + gap * (terms.length - 1),
  };
}
