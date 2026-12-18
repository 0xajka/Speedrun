const TOKEN =
  /(?:\d*\.\d+)[eE][+-]?\d+|(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?(?:E[+-]?\d+|e\d+)?|\.\d+(?:E[+-]?\d+|e\d+)?|[\p{L}]+(?:_[\p{L}\d]+)?|<=|>=|!=|\S/gu;

export function mathsTokens(text: string): string[] {
  return Array.from(text.matchAll(TOKEN), (match) => match[0].replaceAll(/(?<=\d),(?=\d)/gu, ""));
}

export const RELATION = /(<=|>=|!=|≈|=|<|>)/u;
export const LEADING_RELATION = /^(?:<=|>=|!=|≈|=|<|>)/u;

export function expressionLines(lines: readonly string[]) {
  let previous = "";
  return lines.map((line) => {
    const continues = LEADING_RELATION.test(line);
    const text = continues ? previous + line : line;
    previous = text.split(RELATION).at(-1) ?? "";
    return { text, continues };
  });
}
