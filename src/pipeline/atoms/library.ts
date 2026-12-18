import { z } from "zod";
import type { GOAL_KINDS } from "../../../contracts/course/kinds.ts";

type GoalKind = (typeof GOAL_KINDS)[number];

export interface Objective {
  readonly label: string;
  readonly unit: string;
  readonly name: string;
}

export interface AtomBrief {
  readonly teachPrerequisites?: boolean;
  readonly goal: string;
  readonly goalKind: GoalKind | null;
  readonly audience: string | null;
  readonly depth: string | null;
  readonly inScope: readonly string[];
  readonly outOfScope: readonly string[];
  readonly objectives: readonly Objective[];
}

export interface LibrarySource {
  readonly id: string;
  readonly origin: "web" | "upload";
  readonly link: string | null;
  readonly title: string | null;
  readonly tier: number | null;
  readonly publishedAt: string | null;
}

export interface LibraryPassage {
  readonly id: string;
  readonly label: string;
  readonly sourceId: string;
  readonly tier: number | null;
  readonly sourceDate: string | null;
  readonly text: string;
  readonly embedding: readonly number[] | null;
}

export interface SealedItem {
  readonly id: string;
  readonly label: string;
  readonly text: string;
}

export interface Library {
  readonly passages: readonly LibraryPassage[];
  readonly sealedSourceIds: ReadonlySet<string>;
}

export interface RawPassage {
  readonly id: string;
  readonly sourceId: string;
  readonly position: number;
  readonly text: string;
  readonly embedding: readonly number[] | null;
}

const outlineShape = z.object({
  units: z.array(
    z.object({
      title: z.string(),
      topics: z.array(z.object({ name: z.string().min(1) })),
    }),
  ),
});

export function objectivesFrom(quickOutline: unknown): Objective[] {
  if (quickOutline === null || quickOutline === undefined) return [];
  const parsed = outlineShape.safeParse(quickOutline);
  if (!parsed.success) {
    throw new Error(
      `objectivesFrom: brief.quick_outline is not an outline (${parsed.error.message})`,
    );
  }
  return parsed.data.units
    .flatMap((unit) => unit.topics.map((topic) => ({ unit: unit.title, name: topic.name })))
    .map((objective, index) => ({ ...objective, label: `o${index + 1}` }));
}

export function compareText(left: string, right: string) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
export const compareLabels = (a: string, b: string) =>
  Number(a.slice(1)) - Number(b.slice(1)) || compareText(a, b);

const tierRank = (tier: number | null) => tier ?? Number.MAX_SAFE_INTEGER;

type SourceOrder = Pick<LibrarySource, "id" | "tier" | "link" | "title">;

function compareSources(a: SourceOrder, b: SourceOrder): number {
  return (
    tierRank(a.tier) - tierRank(b.tier) ||
    compareText(a.link ?? "", b.link ?? "") ||
    compareText(a.title ?? "", b.title ?? "") ||
    compareText(a.id, b.id)
  );
}

export function orderLibrary<
  S extends SourceOrder,
  P extends Pick<RawPassage, "id" | "sourceId" | "position">,
>(sources: readonly S[], passages: readonly P[]) {
  const order = [...sources].sort(compareSources);
  const byId = new Map(order.map((source, index) => [source.id, { source, index }]));
  const placed = passages.map((passage) => {
    const found = byId.get(passage.sourceId);
    if (found === undefined) {
      throw new Error(
        `buildLibrary: passage ${passage.id} references a source outside this course`,
      );
    }
    return { passage, ...found };
  });
  placed.sort((a, b) => a.index - b.index || a.passage.position - b.passage.position);
  return placed;
}

export function buildLibrary(
  sources: readonly LibrarySource[],
  passages: readonly RawPassage[],
  sealedSourceIds: ReadonlySet<string>,
): Library {
  const placed = orderLibrary(sources, passages);
  return {
    sealedSourceIds,
    passages: placed.map(({ passage, source }, index) => ({
      id: passage.id,
      label: `p${index + 1}`,
      sourceId: passage.sourceId,
      tier: source.tier,
      sourceDate: source.publishedAt,
      text: passage.text,
      embedding: passage.embedding,
    })),
  };
}

export const isSealed = (library: Library, passage: LibraryPassage) =>
  library.sealedSourceIds.has(passage.sourceId);

export const openPassages = (library: Library): LibraryPassage[] =>
  library.passages.filter((passage) => !isSealed(library, passage));

export function sealedItems(rows: readonly { id: string; text: string }[]): SealedItem[] {
  return [...rows]
    .sort((a, b) => compareText(a.text, b.text) || compareText(a.id, b.id))
    .map((row, index) => ({ id: row.id, label: `q${index + 1}`, text: row.text }));
}
