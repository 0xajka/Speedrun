import { randomUUID } from "node:crypto";
import { sha256 } from "../../run/inputs-hash.ts";
import { mapPool } from "../../run/pool.ts";
import { examineCoverage, TAUGHT_STATUSES } from "../coverage.ts";
import type { Metered } from "../deps.ts";
import { type CheckedAtom, extractTopic } from "../extract.ts";
import { buildKit } from "../kit.ts";
import { compareText } from "../library.ts";
import type { ExtractionOptions } from "../precision/refine.ts";
import { mapTopics, type TopicDraft, withEmbeddings } from "../topics.ts";
import type { AtomMapInput, AtomMapRun } from "./types.ts";

type MappedTopic = AtomMapRun["topics"][number];
type MappedAtom = MappedTopic["atoms"][number];
export type DraftMap = Pick<AtomMapRun, "library" | "topicMap" | "topics">;
export type Precision = NonNullable<ExtractionOptions["precision"]>;

const byStatementThenId = (a: MappedAtom, b: MappedAtom) =>
  compareText(a.statement, b.statement) || compareText(a.id, b.id);

function topicId(draft: TopicDraft, precision: Precision) {
  return precision === "fine"
    ? `t-${sha256(JSON.stringify([draft.name, draft.learnerCan, draft.type])).slice(0, 24)}`
    : randomUUID();
}

function atomId(topic: string, atom: CheckedAtom, precision: Precision) {
  if (precision === "standard") return randomUUID();
  const content = JSON.stringify([
    topic,
    atom.kind,
    atom.statement,
    atom.passageId,
    atom.quote,
    atom.notation,
  ]);
  return `a-${sha256(content).slice(0, 24)}`;
}

export async function extractMap(
  input: AtomMapInput,
  metered: Metered,
  precision: Precision,
): Promise<DraftMap> {
  const topicMap = await mapTopics(input.brief, input.library, metered);
  const library = withEmbeddings(input.library, topicMap.passageEmbeddings);
  const topics = await mapPool(topicMap.topics, 4, async (draft) => {
    metered.signal?.throwIfAborted();
    const made = await extractTopic(input.brief, draft, library, metered, {
      precision,
      refineAll: precision === "fine",
    });
    const id = topicId(draft, precision);
    const atoms = made.atoms
      .map((atom) => ({ ...atom, id: atomId(id, atom, precision) }))
      .sort(byStatementThenId);
    return { id, draft, made, atoms, kit: null };
  });
  return { library, topicMap, topics };
}

export function teachTopics(topics: readonly MappedTopic[], metered: Metered) {
  return mapPool(topics, 4, async (topic): Promise<MappedTopic> => {
    metered.signal?.throwIfAborted();
    const taught = topic.atoms.filter((atom) => TAUGHT_STATUSES.has(atom.status));
    const kit =
      topic.made.heldOut === null && taught.length > 0
        ? await buildKit(topic.draft, taught, metered)
        : null;
    return { ...topic, kit };
  });
}

export function measureMap(
  input: AtomMapInput,
  topics: readonly MappedTopic[],
  metered: Metered,
  precision: Precision,
) {
  return examineCoverage(
    input.brief,
    topics.map((topic) => ({
      id: topic.id,
      name: topic.draft.name,
      learnerCan: topic.draft.learnerCan,
      status: topic.made.heldOut === null ? "ok" : "held_out",
      atoms: topic.atoms,
    })),
    input.sealed,
    metered,
    { precision },
  );
}
