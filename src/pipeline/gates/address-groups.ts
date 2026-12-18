import {
  type Chunk,
  CJK_TERMINALS,
  cellsOf,
  chunksOf,
  cjkOnly,
  type Group,
  type Piece,
  type Scan,
  textOf,
} from "./address-chunks.ts";
import { mergeAfter, sentenceFinal } from "./address-joins.ts";
import { CURRENCY, IDNA_DOTS, type Meter, scriptsMix } from "./address-text.ts";

function cjkTrailFrom(scan: Scan, from: number, to: number, lead: boolean): number {
  let start = to;
  while (start > from && CJK_TERMINALS.has(scan.cells[start - 1]?.c ?? "")) {
    scan.meter.steps++;
    start--;
  }
  if (start === to) return to;
  const before = scan.cells[start - 1];
  const settled =
    lead || before?.glyph.cjk === true || (before?.glyph.ascii === true && /^\d$/.test(before.c));
  return settled ? start : to;
}

function unquiet(scan: Scan, from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    scan.meter.steps++;
    if (!scan.cells[i]?.glyph.inert) return true;
  }
  return false;
}

function pureLabel(scan: Scan, piece: Piece | undefined): boolean {
  if (!piece?.run) return false;
  let ascii = false;
  let other = false;
  for (let i = piece.from; i < piece.to; i++) {
    scan.meter.steps++;
    const glyph = scan.cells[i]?.glyph;
    if (!glyph?.plain) return false;
    if (glyph.ascii && glyph.letter) ascii = true;
    if (!glyph.ascii) other = true;
  }
  return !(ascii && other);
}

function describeGroup(scan: Scan, chunks: readonly Chunk[], disguised: boolean): Group {
  const { cells } = scan;
  const { from, to } = groupBounds(scan, chunks);

  const structural = new Set<number>();
  const mathJoins = new Set<number>();
  let candidate = chunks.length > 1;
  for (const chunk of chunks) {
    if (inspectChunk(scan, chunk, from, to, structural, mathJoins)) candidate = true;
  }
  let plain = !disguised;
  const scripts = new Set<string>();
  for (const chunk of chunks) {
    for (const piece of chunk.pieces) {
      if (!plainPiece(scan, piece, from, to, structural, mathJoins, scripts)) plain = false;
    }
  }
  if (scriptsMix(scripts)) plain = false;
  return {
    start: cells[from]?.at ?? 0,
    end: (cells[to - 1]?.at ?? 0) + (cells[to - 1]?.c.length ?? 0),
    plain,
    candidate,
    structuralDots: [...structural].map((i) => cells[i]?.at ?? 0),
  };
}

export function addressGroups(text: string, meter: Meter): Group[] {
  const scan: Scan = { cells: cellsOf(text, meter), meter };
  const chunks = chunksOf(scan);
  const groups: Group[] = [];
  let k = 0;
  while (k < chunks.length) {
    meter.steps++;
    const members = [chunks[k] as Chunk];
    let disguised = false;
    let merge = mergeAfter(scan, chunks, k);
    while (merge.take > 0) {
      for (let j = 1; j <= merge.take; j++) members.push(chunks[k + j] as Chunk);
      disguised ||= merge.disguised;
      k += merge.take;
      merge = mergeAfter(scan, chunks, k);
    }
    k++;
    const group = describeGroup(scan, members, disguised);
    if (group.end > group.start) groups.push(group);
  }
  return groups;
}

function collectStructuralDot(
  scan: Scan,
  pieces: readonly Piece[],
  p: number,
  piece: Piece,
  structural: Set<number>,
) {
  const { cells } = scan;
  const left = pieces[p - 1];
  const right = pieces[p + 1];
  const only = cells[piece.from];
  if (
    only &&
    IDNA_DOTS.has(only.c) &&
    pureLabel(scan, left) &&
    pureLabel(scan, right) &&
    (cjkOnly(scan, left) || cjkOnly(scan, right))
  )
    structural.add(piece.from);
}

function hasEdgeCandidate(scan: Scan, pieces: readonly Piece[], from: number, to: number): boolean {
  const { cells } = scan;

  const opening = pieces[0];
  const closing = pieces.at(-1);
  const openingCandidate =
    pieces.length > 1 &&
    opening &&
    !opening.run &&
    unquiet(scan, Math.max(opening.from, from), opening.to);
  const closingEnd = closing ? Math.min(closing.to, to) : 0;
  if (pieces.length > 1 && closing && !closing.run && closingEnd > closing.from) {
    const text = textOf(scan, closing.from, closingEnd);
    if (
      unquiet(scan, closing.from, closingEnd) &&
      !sentenceFinal(text, cells[closing.from - 1]?.glyph)
    )
      return true;
  }
  return Boolean(openingCandidate);
}

function inspectChunk(
  scan: Scan,
  chunk: Chunk,
  from: number,
  to: number,
  structural: Set<number>,
  mathJoins: Set<number>,
): boolean {
  let candidate = false;
  const pieces = chunk.pieces;
  if (hasEdgeCandidate(scan, pieces, from, to)) candidate = true;

  if (pieces.length === 1 && pieces[0] && !pieces[0].run && pieces[0].to - pieces[0].from === 1)
    mathJoins.add(pieces[0].from);
  for (let p = 1; p < pieces.length - 1; p++) {
    const piece = pieces[p];
    if (!piece || piece.run) continue;
    if (unquiet(scan, piece.from, piece.to)) candidate = true;
    if (piece.to - piece.from !== 1) continue;
    mathJoins.add(piece.from);
    collectStructuralDot(scan, pieces, p, piece, structural);
  }
  return candidate;
}

function plainPiece(
  scan: Scan,
  piece: Piece,
  from: number,
  to: number,
  structural: Set<number>,
  mathJoins: Set<number>,
  scripts: Set<string>,
): boolean {
  const { cells, meter } = scan;
  let plain = true;
  let ascii = false;
  let other = false;
  for (let i = Math.max(piece.from, from); i < Math.min(piece.to, to); i++) {
    meter.steps++;
    const glyph = cells[i]?.glyph;
    if (!glyph) continue;
    if (glyph.letter) {
      if (glyph.script) scripts.add(glyph.script);
      ascii ||= glyph.ascii;
      other ||= !glyph.ascii;
    }

    if (glyph.plain || structural.has(i) || (glyph.mathDot && mathJoins.has(i))) continue;
    plain = false;
  }
  if (piece.run && ascii && other) plain = false;
  return plain;
}

function groupBounds(scan: Scan, chunks: readonly Chunk[]) {
  const { cells } = scan;
  let from = chunks[0]?.from ?? 0;
  let to = chunks.at(-1)?.to ?? 0;
  while (from < to && CURRENCY.has(cells[from]?.c ?? "") && /^\d$/.test(cells[from + 1]?.c ?? ""))
    from++;
  while (from < to && cells[from]?.glyph.edge) from++;
  to = cjkTrailFrom(scan, from, to, chunks.at(-1)?.cjkLead ?? false);
  while (to > from && cells[to - 1]?.glyph.edge) to--;
  return { from, to };
}
