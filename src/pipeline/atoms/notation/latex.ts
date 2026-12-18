const SYMBOL_COMMANDS: Readonly<Record<string, string>> = {
  cdot: "*",
  times: "*",
  ast: "*",
  div: "/",
  le: "<=",
  leq: "<=",
  ge: ">=",
  geq: ">=",
  lt: "<",
  gt: ">",
  approx: "≈",
  neq: "!=",
  ne: "!=",
  pi: "pi",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  sigma: "σ",
  omega: "ω",
  pm: "±",
  left: "",
  right: "",
  displaystyle: "",
  ",": " ",
  ";": " ",
  ":": " ",
  "!": "",
  " ": " ",
  quad: " ",
  qquad: " ",
  "{": "(",
  "}": ")",
  "%": "%",
  $: "$",
};
const LINE_COMMANDS = new Set(["Rightarrow", "Longrightarrow", "implies", "therefore", "\\"]);
const FRACTIONS = new Set(["frac", "dfrac", "tfrac"]);
const TEXT_COMMANDS = new Set(["text", "mathrm", "textrm", "textbf", "mathbf", "operatorname"]);

const PI = "π";

const UNICODE: Readonly<Record<string, string>> = {
  "−": "-",
  "–": "-",
  "×": "*",
  "·": "*",
  "⋅": "*",
  "∙": "*",
  "÷": "/",
  "≠": "!=",
  "≤": "<=",
  "≥": ">=",
  "⩽": "<=",
  "⩾": ">=",
  [PI]: "pi",
};
const VULGAR: Readonly<Record<string, string>> = {
  "½": "1/2",
  "¼": "1/4",
  "¾": "3/4",
  "⅐": "1/7",
  "⅑": "1/9",
  "⅒": "1/10",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅖": "2/5",
  "⅗": "3/5",
  "⅘": "4/5",
  "⅙": "1/6",
  "⅚": "5/6",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};
const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";

const scriptDigits = (run: string, alphabet: string) =>
  Array.from(run, (digit) => String(alphabet.indexOf(digit))).join("");

function fractionAt(fraction: string, before: string, after: string) {
  return /[/^]\s*$/u.test(before) || /^\s*\^/u.test(after) ? `(${fraction})` : fraction;
}

export function plainMaths(text: string): string {
  return text
    .replace(
      /(\d+)[ \t]*([½¼¾⅐⅑⅒⅓-⅞])/gu,
      (_, n: string, glyph: string) => `(${n}+${VULGAR[glyph]})`,
    )
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu, (run) => `^${scriptDigits(run, SUPERSCRIPTS)}`)
    .replace(/[₀₁₂₃₄₅₆₇₈₉]+/gu, (run) => `_${scriptDigits(run, SUBSCRIPTS)}`)
    .replace(/[½¼¾⅐⅑⅒⅓-⅞]/gu, (ch, at: number, source: string) =>
      fractionAt(VULGAR[ch] ?? ch, source.slice(0, at), source.slice(at + 1)),
    )
    .replace(/[−–×·⋅∙÷≠≤≥⩽⩾π]/gu, (ch) => UNICODE[ch] ?? ch);
}

interface Reader {
  readonly text: string;
  at: number;
}

function commandName(reader: Reader): string {
  const rest = reader.text.slice(reader.at);
  const word = /^[A-Za-z]+/.exec(rest)?.[0] ?? rest.slice(0, 1);
  reader.at += word.length;
  return word;
}

function group(reader: Reader): string | null {
  while (reader.text[reader.at] === " ") reader.at += 1;
  if (reader.text[reader.at] !== "{") {
    const single = reader.text[reader.at];
    if (single === undefined) return null;
    reader.at += 1;
    return single;
  }
  let depth = 0;
  const start = reader.at + 1;
  for (; reader.at < reader.text.length; reader.at += 1) {
    const letter = reader.text[reader.at];
    if (letter === "\\") reader.at += 1;
    else if (letter === "{") depth += 1;
    else if (letter === "}") {
      depth -= 1;
      if (depth === 0) {
        reader.at += 1;
        return reader.text.slice(start, reader.at - 1);
      }
    }
  }
  return null;
}

function readFraction(reader: Reader, before: string): string | null {
  const top = group(reader);
  const bottom = group(reader);
  if (top === null || bottom === null) return null;
  const [over, under] = [latexToPlain(top), latexToPlain(bottom)];
  if (over === null || under === null) return null;
  const fraction = `(${over})/(${under})`;
  return fractionAt(fraction, before, reader.text.slice(reader.at));
}

function command(reader: Reader, before: string): string | null {
  const name = commandName(reader);
  if (LINE_COMMANDS.has(name)) return "\n";
  const symbol = SYMBOL_COMMANDS[name];
  if (symbol !== undefined) return symbol;
  if (TEXT_COMMANDS.has(name)) {
    const content = group(reader);
    return content === null ? null : latexToPlain(content);
  }
  if (FRACTIONS.has(name)) return readFraction(reader, before);
  if (name === "sqrt") {
    if (reader.text[reader.at] === "[") return null;
    const inside = group(reader);
    const plain = inside === null ? null : latexToPlain(inside);
    return plain === null ? null : `sqrt(${plain})`;
  }
  return null;
}

function readPiece(reader: Reader, before: string): string | null {
  const letter = reader.text[reader.at] ?? "";
  reader.at += 1;
  switch (letter) {
    case "\\":
      return command(reader, before);
    case "_": {
      const sub = group(reader);
      return sub === null ? null : `_${sub.replace(/\s/g, "")}`;
    }
    case "{":
      return "(";
    case "}":
      return ")";
    case "&":
      return /^\s*(?:[=<>≈]|\\(?:leq?|geq?|approx|neq?)(?![A-Za-z]))/u.test(
        reader.text.slice(reader.at),
      )
        ? ""
        : null;
    case "$":
      return null;
    default:
      return letter;
  }
}

function latexToPlain(latex: string): string | null {
  const reader: Reader = { text: latex, at: 0 };
  let out = "";
  while (reader.at < reader.text.length) {
    const piece = readPiece(reader, out);
    if (piece === null) return null;
    out += piece;
  }
  return plainMaths(out);
}

export function latexLines(latex: string): string[] | null {
  const trimmed = latex.trim();
  const delimited = /^(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\(([\s\S]+)\\\)|\\\[([\s\S]+)\\\])$/u.exec(
    trimmed,
  );
  const content = delimited?.slice(1).find((part) => part !== undefined) ?? trimmed;
  const mixed = content.replace(
    /(?<![\d.])(\d+)\s*\\(?:[dt]?frac)\{(\d+)\}\{(\d+)\}/gu,
    (whole, integral: string, top: string, bottom: string) =>
      Number(top) < Number(bottom) ? `(${integral}+${top}/${bottom})` : whole,
  );
  const aligned = /^\s*\\begin\{(aligned|align\*?)\}([\s\S]*)\\end\{\1\}\s*$/u.exec(mixed);
  const plain = latexToPlain(aligned?.[2] ?? mixed);
  if (plain === null) return null;
  return plain
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
