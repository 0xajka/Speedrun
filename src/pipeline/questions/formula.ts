type Token =
  | { readonly kind: "num"; readonly value: number }
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "op"; readonly value: string };

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z_0-9]*)|([-+*/^()]))/y;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let end = 0;
  while (end < source.length) {
    TOKEN.lastIndex = end;
    const match = TOKEN.exec(source);
    if (match === null) {
      if (source.slice(end).trim() === "") break;
      throw new Error(`evalFormula: cannot read "${source.slice(end).trim()}"`);
    }
    end = TOKEN.lastIndex;
    if (match[1] !== undefined) tokens.push({ kind: "num", value: Number(match[1]) });
    else if (match[2] !== undefined) tokens.push({ kind: "name", value: match[2] });
    else tokens.push({ kind: "op", value: match[3] ?? "" });
  }
  return tokens;
}

class Parser {
  readonly #tokens: readonly Token[];
  readonly #givens: Readonly<Record<string, number>>;
  #at = 0;

  constructor(tokens: readonly Token[], givens: Readonly<Record<string, number>>) {
    this.#tokens = tokens;
    this.#givens = givens;
  }

  parse(): number {
    const value = this.#sum();
    if (this.#at < this.#tokens.length) throw new Error("evalFormula: unexpected trailing text");
    return value;
  }

  #peekOp(...ops: string[]): string | null {
    const token = this.#tokens[this.#at];
    return token?.kind === "op" && ops.includes(token.value) ? token.value : null;
  }

  #sum(): number {
    let left = this.#product();
    for (let op = this.#peekOp("+", "-"); op !== null; op = this.#peekOp("+", "-")) {
      this.#at += 1;
      const right = this.#product();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  #product(): number {
    let left = this.#unary();
    for (let op = this.#peekOp("*", "/"); op !== null; op = this.#peekOp("*", "/")) {
      this.#at += 1;
      const right = this.#unary();
      if (op === "/" && right === 0) throw new Error("evalFormula: division by zero");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  #unary(): number {
    if (this.#peekOp("-") !== null) {
      this.#at += 1;
      return -this.#unary();
    }
    return this.#power();
  }

  #power(): number {
    const base = this.#atom();
    if (this.#peekOp("^") === null) return base;
    this.#at += 1;
    return base ** this.#unary();
  }

  #atom(): number {
    const token = this.#tokens[this.#at];
    this.#at += 1;
    if (token?.kind === "num") return token.value;
    if (token?.kind === "name") {
      const value = this.#givens[token.value];
      if (value === undefined) throw new Error(`evalFormula: no given named ${token.value}`);
      return value;
    }
    if (token?.kind === "op" && token.value === "(") {
      const inner = this.#sum();
      if (this.#peekOp(")") === null) throw new Error("evalFormula: missing )");
      this.#at += 1;
      return inner;
    }
    throw new Error("evalFormula: the formula ends too soon");
  }
}

export function evalFormula(formula: string, givens: Readonly<Record<string, number>>): number {
  const value = new Parser(tokenize(formula), givens).parse();
  if (!Number.isFinite(value)) throw new Error("evalFormula: the result is not a finite number");
  return value;
}

export function formulaNames(formula: string): string[] {
  return [
    ...new Set(tokenize(formula).flatMap((token) => (token.kind === "name" ? [token.value] : []))),
  ];
}

export function fillTemplate(template: string, givens: Readonly<Record<string, number>>): string {
  return template.replace(/\{([A-Za-z_][A-Za-z_0-9]*)\}/g, (match, name: string) =>
    givens[name] === undefined ? match : String(givens[name]),
  );
}

export function roundKey(value: number): number {
  return Number(value.toPrecision(10));
}
