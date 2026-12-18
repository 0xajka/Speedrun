import type { DraftMap } from "../../atoms/mapping/stages.ts";
import type { OrganizedCourse, PlacedTopic } from "../../organize/types.ts";
import { sha256 } from "../../run/inputs-hash.ts";

type DraftTopic = DraftMap["topics"][number];

export function claimIndex(topics: readonly DraftTopic[], superseded: ReadonlySet<string>) {
  const pairs = topics.flatMap((t) =>
    t.atoms.flatMap((a) => (superseded.has(a.id) ? [] : [{ ...a, origin: t.id }])),
  );
  return new Map(pairs.map((a) => [a.id, a]));
}

export type ClaimIndex = ReturnType<typeof claimIndex>;

function identity(topic: PlacedTopic, index: ClaimIndex, used: Set<string>) {
  if (!topic.atoms.length) throw new Error(`lineage: empty topic ${topic.name}`);
  const from = new Set<string>();
  for (const a of topic.atoms) {
    const source = index.get(a.id);
    if (
      !source ||
      a.statement !== source.statement ||
      a.kind !== source.kind ||
      a.notation !== (source.notation !== null)
    )
      throw new Error(`lineage: unverified atom in ${topic.name}: ${a.id}`);
    if (used.has(a.id)) throw new Error(`lineage: repeated atom ${a.id}`);
    used.add(a.id);
    from.add(source.origin);
  }
  const key = JSON.stringify([topic.type, topic.atoms.map((a) => a.id).sort()]);
  return { ...topic, id: `t-${sha256(key).slice(0, 24)}`, from: [...from] };
}

export function stableOrganization(raw: OrganizedCourse, index: ClaimIndex): OrganizedCourse {
  const used = new Set<string>();
  const topics = new Map(raw.topics.map((t) => [t.id, identity(t, index, used)]));
  if (topics.size !== raw.topics.length) throw new Error("lineage: duplicate topic id");
  if (used.size !== index.size) throw new Error("lineage: the organization lost a verified atom");
  const packed = raw.units.flatMap((u) => u.lessons.flatMap((l) => l.topics));
  if (
    !packed.length ||
    new Set(packed).size !== topics.size ||
    packed.length !== topics.size ||
    raw.order.length !== packed.length ||
    raw.order.some((id, i) => packed[i] !== id)
  )
    throw new Error("lineage: the packed lessons must teach each topic once in the checked order");
  const resolve = (key: string) => {
    const topic = topics.get(key);
    if (!topic) throw new Error(`lineage: unknown topic ${key}`);
    return topic;
  };
  const idOf = (key: string) => resolve(key).id;
  const rank = new Map(raw.order.map((id, i) => [id, i]));
  const needs = raw.needs.map((edge) => {
    if ((rank.get(edge.needs) ?? Infinity) >= (rank.get(edge.topic) ?? -1))
      throw new Error("lineage: invalid or late prerequisite");
    return { ...edge, topic: idOf(edge.topic), needs: idOf(edge.needs) };
  });
  return {
    topics: raw.order.map(resolve),
    order: raw.order.map(idOf),
    needs,
    units: raw.units.map((u) => ({
      ...u,
      lessons: u.lessons.map((l) => ({ ...l, topics: l.topics.map(idOf) })),
    })),
    log: raw.log,
  };
}
