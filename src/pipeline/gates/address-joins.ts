import {
  ASCII_DOT_WORD,
  type Chunk,
  CLOSERS,
  DOT,
  hasRun,
  head,
  OPENING,
  type Piece,
  type Scan,
  STOPS,
  tail,
  textOf,
  WILDCARD,
} from "./address-chunks.ts";
import {
  ASCII_WRAPPERS,
  type Glyph,
  glyphOf,
  IDNA_DOTS,
  INERT,
  isAscii,
  lookalikeEnding,
} from "./address-text.ts";

function triggers(text: string): boolean {
  for (const c of text) {
    if (c === "." || c === "/" || c === "\\" || c === "@") return true;
    if ((c.codePointAt(0) ?? 0) >= 128 && !INERT.has(c)) return true;
  }
  return false;
}

export function sentenceFinal(text: string, lastLetter: Glyph | undefined): boolean {
  const chars = Array.from(text);
  let end = chars.length;
  while (end > 0 && CLOSERS.has(chars[end - 1] ?? "")) end--;
  let start = end;
  const stop = (c: string) =>
    c === "." || STOPS.has(c) || (IDNA_DOTS.has(c) && lastLetter?.cjk === true);
  while (start > 0 && stop(chars[start - 1] ?? "")) start--;
  if (start === end || OPENING.has(chars[start - 1] ?? "")) return false;
  return chars.slice(0, start).every((c) => c !== "." && !IDNA_DOTS.has(c));
}

function schemeColon(text: string): boolean {
  return (
    Array.from(text)
      .filter((c) => !ASCII_WRAPPERS.has(c))
      .join("") === ":"
  );
}

function trimEdges(chars: readonly string[]): string[] {
  const edge = (c: string | undefined) =>
    c !== undefined && (ASCII_WRAPPERS.has(c) || INERT.has(c));
  let from = 0;
  let to = chars.length;
  while (from < to && edge(chars[from])) from++;
  while (to > from && edge(chars[to - 1])) to--;
  return chars.slice(from, to);
}

function clusters(chars: readonly string[]): string[] {
  const out: string[] = [];
  for (const c of chars) {
    const last = out.length - 1;
    if (glyphOf(c).mark && last >= 0) out[last] += c;
    else out.push(c);
  }
  return out.map((c) => (Array.from(c).length === 1 ? c : WILDCARD));
}

function markRuns(chars: readonly string[]): string[] {
  const out: string[] = [];
  let open = false;
  for (const c of chars) {
    const mark = glyphOf(c).mark;
    if (mark && open) continue;
    out.push(mark ? WILDCARD : c);
    open = mark;
  }
  return out;
}

function dotCores(text: string): string[][] {
  const raw = Array.from(text);
  const bare = raw.filter((c) => !ASCII_WRAPPERS.has(c));
  const unwrapped = bare.filter((c) => !INERT.has(c));
  return [raw, trimEdges(raw), bare, unwrapped].flatMap((chars) => [
    chars,
    chars.filter((c) => !glyphOf(c).ignorable),
    clusters(chars),
    markRuns(chars),
  ]);
}

function dotShape(core: readonly string[]): boolean {
  if (core.length !== 3) return false;
  let ascii = 0;
  for (let i = 0; i < 3; i++) {
    const c = core[i] ?? "";
    if (c === WILDCARD || !glyphOf(c).ascii) continue;
    const want = DOT[i] ?? "";
    if (c.toLowerCase() !== want && !(want === "o" && c === "0")) return false;
    ascii++;
  }
  return ascii > 0 || core.some((c) => c === WILDCARD || !glyphOf(c).plain);
}

function dotWordLike(text: string): boolean {
  if (isAscii(text)) return ASCII_DOT_WORD.test(text);
  if (text.length > 48) return false;
  return dotCores(text).some(dotShape);
}

function runPieces(chunk: Chunk | undefined): Piece[] {
  return chunk ? chunk.pieces.filter((p) => p.run) : [];
}

function latinEdge(scan: Scan, chunk: Chunk | undefined, last: boolean): boolean {
  const runs = runPieces(chunk);
  const piece = last ? runs.at(-1) : runs[0];
  if (!piece) return false;
  for (let i = piece.from; i < piece.to; i++) {
    scan.meter.steps++;
    if (scan.cells[i]?.glyph.script === "Latin") return true;
  }
  return false;
}

function disguisedWord(scan: Scan, chunk: Chunk): boolean {
  const first = chunk.pieces[0];
  if (!first?.run) return false;
  if (lookalikeEnding(textOf(scan, first.from, first.to))) return true;
  let ascii = false;
  let foreign = false;
  for (let i = first.from; i < first.to; i++) {
    scan.meter.steps++;
    const glyph = scan.cells[i]?.glyph;
    if (!glyph) continue;
    if (glyph.ascii && glyph.letter) ascii = true;
    if (glyph.mark || (glyph.letter && !glyph.ascii && glyph.script !== "Latin")) foreign = true;
  }
  return ascii && foreign;
}

interface Merge {
  readonly take: number;
  readonly disguised: boolean;
}

const NO_MERGE: Merge = { take: 0, disguised: false };

export function mergeAfter(scan: Scan, chunks: readonly Chunk[], k: number): Merge {
  const left = chunks[k];
  if (!left || !hasRun(scan, left)) return NO_MERGE;
  let m = k + 1;
  while (chunks[m] && !hasRun(scan, chunks[m] as Chunk)) m++;
  const right = chunks[m];
  if (!right) return NO_MERGE;
  if (m > k + 1) {
    return mergeAcrossPunctuation(scan, chunks, k, m, right);
  }
  const rightText = textOf(scan, right.from, right.to);
  const next = chunks[k + 2];
  if (next && dotWordLike(rightText) && hasRun(scan, next)) {
    const anyAscii = /[A-Za-z0-9]/.test(rightText);
    if (anyAscii || (latinEdge(scan, left, true) && latinEdge(scan, next, false)))
      return { take: 2, disguised: !ASCII_DOT_WORD.test(rightText) };
  }
  return adjacentMerge(scan, left, right, rightText);
}

function mergeAcrossPunctuation(
  scan: Scan,
  chunks: readonly Chunk[],
  k: number,
  m: number,
  right: Chunk,
): Merge {
  const middle = chunks.slice(k + 1, m).map((c) => textOf(scan, c.from, c.to));
  const joined = middle.join("");
  const first = middle[0] ?? "";
  const reopened = middle
    .slice(1)
    .every((t) => Array.from(t).every((c) => INERT.has(c) || ASCII_WRAPPERS.has(c)));
  if (CLOSERS.has(Array.from(first)[0] ?? "") && sentenceFinal(first, undefined) && reopened)
    return NO_MERGE;
  if (triggers(joined)) return { take: m - k, disguised: false };
  if (schemeColon(joined) && /^[([]?[\\/]/.test(head(scan, right)))
    return { take: m - k, disguised: false };
  return NO_MERGE;
}
function adjacentMerge(scan: Scan, left: Chunk, right: Chunk, rightText: string): Merge {
  const after = tail(scan, left);
  const before = head(scan, right);
  const lastRun = runPieces(left).at(-1);
  const lastGlyph = lastRun ? scan.cells[lastRun.to - 1]?.glyph : undefined;
  const one = { take: 1, disguised: false };
  if (/\.$/.test(after) && /^[([{<]+[^\s()[\]{}<>]+[)\]}>]+$/.test(rightText)) return one;
  if (after === "." && latinEdge(scan, left, true) && disguisedWord(scan, right)) return one;
  if (triggers(after) && !sentenceFinal(after, lastGlyph)) return one;
  if (/:[)\]]?$/.test(after) && /^[[(]?[\\/]/.test(before)) return one;
  if (triggers(before)) return one;
  return NO_MERGE;
}
