import { ASCII_WRAPPERS, glyphOf, MATH_DOTS, type Meter } from "./address-text.ts";
import { followingGap, type Host, type Join, type Kind, type Token } from "./address-tokens.ts";
import { LOCALHOST, skeleton, spacedJoin } from "./address-verdict.ts";

function labelChar(c: string): boolean {
  return glyphOf(c).run || c === "-" || c === "_" || c === "|";
}

export function tokenize(text: string, meter: Meter): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  let current: { kind: Kind; text: string; start: number } | undefined;
  for (const c of text) {
    meter.steps++;
    const kind: Kind = labelChar(c) ? "label" : glyphOf(c).space ? "space" : "mark";
    if (current && current.kind === kind) current.text += c;
    else {
      if (current) tokens.push({ ...current, end: at });
      current = { kind, text: c, start: at };
    }
    at += c.length;
  }
  if (current) tokens.push({ ...current, end: at });
  return tokens;
}

export function stripWrappers(text: string): string {
  return Array.from(text)
    .filter((c) => !ASCII_WRAPPERS.has(c))
    .join("");
}

function dotsJoin(text: string): "dot" | "rebuilt" | undefined {
  const chars = Array.from(text);
  const first = chars.indexOf(".");
  const last = chars.lastIndexOf(".");
  if (first < 0) return;
  const before = chars.slice(0, first).some((c) => ASCII_WRAPPERS.has(c));
  const after = chars.slice(last + 1).some((c) => ASCII_WRAPPERS.has(c));
  return before && after ? "rebuilt" : "dot";
}

function gapJoin(gap: readonly Token[], right: Token, after: Token | undefined): Join | undefined {
  const text = gap.map((t) => t.text).join("");
  const bare = stripWrappers(text);
  const core = bare.replace(/[ \t\n\r\f\v]+/g, "");
  if (core.length === 1 && MATH_DOTS.has(core)) return "math";
  if (!/^\.+$/.test(core)) return;
  if (!/[ \t\n\r\f\v]/.test(text)) return dotsJoin(text);
  return spacedJoin(text, bare, right, after);
}

function dotLabel(token: Token | undefined): boolean {
  return token?.kind === "label" && /^d[o0]t$/i.test(token.text);
}

function wrapperGap(gap: readonly Token[]): boolean {
  return (
    gap.length > 0 &&
    gap.every((t) => t.kind === "space" || Array.from(t.text).every((c) => ASCII_WRAPPERS.has(c)))
  );
}

function connect(
  tokens: readonly Token[],
  i: number,
  meter: Meter,
): { join: Join; next: number; soft: boolean } | undefined {
  const first = followingGap(tokens, i, meter);
  if (!first) return;
  const { gap, j } = first;

  const right = tokens[j];
  if (!right || !gap.length) return;
  const via = gapJoin(gap, right, tokens[j + 1]);
  if (via) {
    const soft = gap.some((t) => Array.from(t.text).some((c) => ASCII_WRAPPERS.has(c)));
    return { join: via, next: j, soft };
  }
  if (!dotLabel(right) || !wrapperGap(gap)) return;
  const next = followingGap(tokens, j, meter);
  if (!next) return;
  const { gap: second, j: k } = next;

  if (!tokens[k] || !wrapperGap(second)) return;
  const plainWord =
    right.text === "dot" &&
    gap.every((t) => t.kind === "space") &&
    second.every((t) => t.kind === "space");
  return { join: plainWord ? "word" : "rebuilt", next: k, soft: false };
}

function tailAt(text: string, end: number, acrossWrappers: boolean): string {
  let from = end;
  if (acrossWrappers) while (from < text.length && ")]}>\"'`".includes(text[from] ?? "")) from++;
  const tail = /\.?((?::\d+|:[\dOoIl|]{1,5}\b|\/|[?#](?=[^\s.,;!?]))[^\s]*)/y;
  tail.lastIndex = from;
  const match = tail.exec(text);
  if (!match) return "";
  return text.slice(end, from) + (match[1] ?? "");
}

export function hostsIn(
  text: string,
  tokens: readonly Token[],
  meter: Meter,
  skip: (start: number) => boolean,
  fusedAt: (token: Token) => boolean,
  visit: (host: Host, start: number, end: number) => void,
) {
  let tailEnd = 0;
  for (let i = 0; i < tokens.length; i++) {
    meter.steps++;
    const first = tokens[i];
    if (first?.kind !== "label" || first.start < tailEnd || skip(first.start)) continue;
    const { labels, joins, soft, at } = connectedLabels(tokens, first, i, meter, skip);

    i = at;
    const last = labels.at(-1) as Token;
    const across =
      labels.length > 1 ||
      skeleton(first.text) === LOCALHOST ||
      /^(?:\d+|0x[\da-f]+)$/i.test(first.text);
    const tail = tailAt(text, last.end, across);
    meter.steps += tail.length + labels.length;
    if (tail) tailEnd = last.end + tail.length;
    visit(
      { labels, joins, soft, tail, fused: labels.some(fusedAt) },
      first.start,
      last.end + tail.length,
    );
    visitParts({ labels, joins, soft, tail, fused: false }, meter, fusedAt, visit);
  }
}

function connectedLabels(
  tokens: readonly Token[],
  first: Token,
  i: number,
  meter: Meter,
  skip: (start: number) => boolean,
) {
  const labels = [first];
  const joins: Join[] = [];
  const soft: boolean[] = [];
  let at = i;
  for (;;) {
    meter.steps++;
    const next = connect(tokens, at, meter);
    if (!next) break;
    const label = tokens[next.next];
    if (!label || skip(label.start)) break;
    joins.push(next.join);
    soft.push(next.soft);
    labels.push(label);
    at = next.next;
  }
  return { labels, joins, soft, at };
}

function visitParts(
  host: Host,
  meter: Meter,
  fusedAt: (token: Token) => boolean,
  visit: VisitHost,
) {
  const { labels, joins, soft, tail } = host;
  const cut = (n: number) => joins[n] === "word" || joins[n] === "math" || soft[n] === true;
  if (!joins.some((_, n) => cut(n))) return;
  let begin = 0;
  for (let n = 0; n < labels.length; n++) {
    if (n < labels.length - 1 && !cut(n)) continue;
    if (n > begin) {
      meter.steps += n + 1 - begin;
      const part = labels.slice(begin, n + 1);
      const partTail = n === labels.length - 1 ? tail : "";
      const head = part[0] as Token;
      const end = (part.at(-1) as Token).end + partTail.length;
      visit(
        {
          labels: part,
          joins: joins.slice(begin, n),
          soft: soft.slice(begin, n),
          tail: partTail,
          fused: part.some(fusedAt),
        },
        head.start,
        end,
      );
    }
    begin = n + 1;
  }
}

export type VisitHost = (host: Host, start: number, end: number) => void;
