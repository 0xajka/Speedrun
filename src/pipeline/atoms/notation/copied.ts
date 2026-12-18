import { latexLines, plainMaths } from "./latex.ts";
import { expressionLines, mathsTokens } from "./tokens.ts";
import { unitName } from "./units.ts";

const OPERAND = /^(?:[\p{L}\d]|\.\d)/u;
const OPERATOR = /^[+\-*/^_±]$/u;
function tokens(text: string): string[] {
  const result: string[] = [];
  for (const token of mathsTokens(plainMaths(text))) {
    if (
      token === ")" &&
      result.at(-2) === "(" &&
      !OPERAND.test(result.at(-3) ?? "") &&
      OPERAND.test(result.at(-1) ?? "")
    ) {
      result.splice(result.length - 2, 1);
    } else {
      result.push(token);
    }
  }
  return result;
}

function completeExpression(source: readonly string[], start: number, end: number): boolean {
  const before = source[start - 1] ?? "";
  const after = source[end] ?? "";
  const unit = unitName(after);
  const dropsUnit =
    /^(?:\d|\.\d)/u.test(source[end - 1] ?? "") &&
    unit !== undefined &&
    !(unit === "in" && /^\p{L}{2,}$/u.test(source[end + 1] ?? ""));
  return (
    !dropsUnit &&
    !OPERATOR.test(before) &&
    !OPERATOR.test(after) &&
    !/^(?:\d|\.\d|\)|\p{L}$)/u.test(before) &&
    !/^(?:\d|\.\d|\(|\p{L}$)/u.test(after)
  );
}

function contains(source: readonly string[], wanted: readonly string[]) {
  return (
    wanted.length > 0 &&
    source.some(
      (token, start) =>
        token === wanted[0] &&
        wanted.every((part, index) => source[start + index] === part) &&
        completeExpression(source, start, start + wanted.length),
    )
  );
}

const TEX_SPAN =
  /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\\begin\{(?:aligned|align\*?)\}[\s\S]*?\\end\{(?:aligned|align\*?)\})/gu;

export function firstUncopiedLine(lines: readonly string[], passage: string): number {
  const sources = passage.split(TEX_SPAN).flatMap((fragment) => {
    const parsed = /[\\$]/u.test(fragment) ? latexLines(fragment) : null;
    const prose = fragment.replace(
      /\b((?:problem|exercise|example|item|question|step|section|chapter|page|figure|table)\s+\d+|in\s+\d{4})(?=[ \t]+\p{L}[\p{L}\d_]*\s*[=<>≈≠≤≥])/giu,
      "$1:",
    );
    return expressionLines(parsed ?? prose.split(/\r?\n/)).map((line) => tokens(line.text));
  });
  return expressionLines(lines).findIndex((line) => {
    const wanted = tokens(line.text);
    return !sources.some((source) => contains(source, wanted));
  });
}
