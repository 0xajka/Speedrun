import { askAgent } from "./ask.ts";
import type { Metered } from "./deps.ts";
import type { AtomBrief } from "./library.ts";
import { compareText } from "./library.ts";
import { PromptBlock, prompt } from "./prompt.ts";
import { type ConsolidatedTopics, consolidatedTopicsRecord, toolFor } from "./records.ts";
import { briefBlock, objectivesBlock } from "./render.ts";
import type { Dropped, TopicDraft } from "./topic-draft.ts";

const CONSOLIDATE_MAX_TOKENS = 8000;

const consolidateTool = toolFor(
  "consolidated_topics",
  "Merges, drops and renames for the candidate topics",
  consolidatedTopicsRecord,
);

const topicLabel = (index: number) => `t${index + 1}`;

function candidatesBlock(topics: readonly TopicDraft[]) {
  return PromptBlock.join(
    topics.map(
      (topic, index) => prompt`${PromptBlock.reference(topicLabel(index))}. ${topic.name}
The learner can: ${topic.learnerCan}
Type: ${topic.type}
${topic.from === "sources" ? "from the sources" : "from the outline"}`,
    ),
    "\n\n",
  );
}

function consolidationProblem(topics: readonly TopicDraft[], record: ConsolidatedTopics) {
  const known = new Set(topics.map((_topic, index) => topicLabel(index)));
  const merged = record.merges.flatMap((merge) => merge.topics);
  const named = [
    ...merged,
    ...record.drops.map((d) => d.topic),
    ...record.renames.map((r) => r.topic),
  ];
  const unknown = named.find((label) => !known.has(label));
  if (unknown !== undefined) return `${unknown} is not a candidate topic`;
  if (new Set(merged).size !== merged.length) return "a topic is in two merges";
  if (record.merges.some((merge) => merge.topics.length < 2)) return "a merge names one topic";
  const fixed = new Set(merged);
  const clash = [...record.drops.map((d) => d.topic), ...record.renames.map((r) => r.topic)].find(
    (label) => fixed.has(label),
  );
  if (clash !== undefined) return `${clash} is merged and also dropped or renamed`;
  const outline = record.drops.find(
    (drop) => topics[Number(drop.topic.slice(1)) - 1]?.from !== "sources",
  );
  return outline === undefined
    ? null
    : `${outline.topic} came from the outline and cannot be dropped`;
}

function mean(vectors: readonly (readonly number[])[]): number[] {
  const width = vectors[0]?.length ?? 0;
  return Array.from(
    { length: width },
    (_v, i) => vectors.reduce((sum, vector) => sum + (vector[i] ?? 0), 0) / vectors.length,
  );
}

function mergeDrafts(name: string, members: readonly TopicDraft[]): TopicDraft {
  const lead = members.find((member) => member.from !== "sources") ?? members[0];
  if (lead === undefined) throw new Error("mergeDrafts: a merge needs topics");
  const names = members.flatMap((member) => [member.name, ...member.otherNames]);
  return {
    ...lead,
    name,
    from: members.some((member) => member.from !== "sources") ? lead.from : "sources",
    evidence: [...new Set(members.flatMap((member) => member.evidence))],
    otherNames: [...new Set(names)].filter((other) => other.toLowerCase() !== name.toLowerCase()),
    embedding: mean(members.map((member) => member.embedding)),
  };
}

export function applyConsolidation(
  topics: readonly TopicDraft[],
  record: ConsolidatedTopics,
): { topics: TopicDraft[]; dropped: Dropped[] } {
  const at = (label: string) => topics[Number(label.slice(1)) - 1];
  const gone = new Set([
    ...record.merges.flatMap((merge) => merge.topics),
    ...record.drops.map((drop) => drop.topic),
  ]);
  const renamed = new Map(record.renames.map((rename) => [rename.topic, rename.name]));
  const kept = topics.flatMap((topic, index) => {
    const label = topicLabel(index);
    if (gone.has(label)) return [];
    const name = renamed.get(label);
    if (name === undefined || name === topic.name) return [topic];
    return [{ ...topic, name, otherNames: [...new Set([topic.name, ...topic.otherNames])] }];
  });
  const merged = record.merges.map((merge) =>
    mergeDrafts(
      merge.name,
      merge.topics.flatMap((label) => at(label) ?? []),
    ),
  );
  const dropped = record.drops.map((drop) => ({
    name: at(drop.topic)?.name ?? drop.topic,
    reason: `consolidated: ${drop.reason}`,
  }));
  return { topics: oneTopicPerName([...kept, ...merged]), dropped };
}

export async function consolidate(brief: AtomBrief, topics: readonly TopicDraft[], meter: Metered) {
  if (topics.length < 2) return { topics: [...topics], dropped: [] };
  const answer = await askAgent(meter, {
    agent: "topicMapper",
    liveOnly: true,
    prompt: "topic-mapper-consolidate-v1.md",
    values: {
      brief: briefBlock(brief),
      outline: objectivesBlock(brief.objectives),
      topics: candidatesBlock(topics),
    },
    tool: consolidateTool,
    record: consolidatedTopicsRecord,
    label: "topic mapper (consolidate)",
    maxTokens: CONSOLIDATE_MAX_TOKENS,
    validate: (record) => consolidationProblem(topics, record),
  });
  return applyConsolidation(topics, answer.value);
}

export function oneTopicPerName(topics: readonly TopicDraft[]): TopicDraft[] {
  const byName = new Map<string, TopicDraft>();
  for (const draft of topics) {
    const key = draft.name.trim().toLowerCase();
    const first = byName.get(key);
    byName.set(
      key,
      first === undefined
        ? draft
        : { ...first, evidence: [...new Set([...first.evidence, ...draft.evidence])] },
    );
  }
  return [...byName.values()].sort((a, b) => compareText(a.name, b.name));
}
