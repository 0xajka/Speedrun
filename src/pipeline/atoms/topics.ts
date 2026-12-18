import { joinCalls } from "../tools/join-calls.ts";
import { askAgent } from "./ask.ts";
import { consolidate, oneTopicPerName } from "./consolidate.ts";
import type { Dropped, TopicDraft, TopicType } from "./topic-draft.ts";

export type { TopicDraft, TopicFrom, TopicType } from "./topic-draft.ts";

import type { Metered } from "./deps.ts";
import { type AtomBrief, type Library, type LibraryPassage, openPassages } from "./library.ts";
import { cosine } from "./packet.ts";
import { goalTopicsRecord, type SourceTopics, sourceTopicsRecord, toolFor } from "./records.ts";
import { briefBlock, objectivesBlock } from "./render.ts";
import { sourceBatches } from "./source-batches.ts";

const TOPIC_MERGE_SIMILARITY = 0.6;
const MAP_MAX_TOKENS = 8000;

export interface TopicMap {
  readonly topics: readonly TopicDraft[];
  readonly dropped: readonly Dropped[];
  readonly researchRequests: readonly string[];
  readonly passageEmbeddings: readonly { readonly id: string; readonly embedding: number[] }[];
}

interface Listed {
  readonly name: string;
  readonly learnerCan: string;
  readonly type: TopicType;
  readonly evidence: readonly string[];
  readonly embedding: readonly number[];
}

export async function embedLibrary(
  library: Library,
  meter: Metered,
): Promise<{ library: Library; added: { id: string; embedding: number[] }[] }> {
  const missing = openPassages(library).filter((passage) => passage.embedding === null);
  const vectors = await meter.embed(missing.map((passage) => passage.text));
  const added = missing.map((passage, index) => ({
    id: passage.id,
    embedding: vectors[index] ?? [],
  }));
  return { library: withEmbeddings(library, added), added };
}

const goalTool = toolFor("goal_topics", "Topics a learner needs for the goal", goalTopicsRecord);
const sourceTool = toolFor("source_topics", "Topics the sources teach", sourceTopicsRecord);

function goalPass(brief: AtomBrief, meter: Metered) {
  return askAgent(meter, {
    agent: "topicMapper",
    liveOnly: true,
    prompt: "topic-mapper-goal-v1.md",
    values: { brief: briefBlock(brief), outline: objectivesBlock(brief.objectives) },
    tool: goalTool,
    record: goalTopicsRecord,
    label: "topic mapper (from the goal)",
    maxTokens: MAP_MAX_TOKENS,
  });
}

async function sourcePass(brief: AtomBrief, passages: readonly LibraryPassage[], meter: Metered) {
  const topics: SourceTopics["topics"] = [];
  for (const batch of sourceBatches(passages)) {
    const answer = await askAgent(meter, {
      agent: "topicMapper",
      prompt: "topic-mapper-sources-v1.md",
      values: { brief: briefBlock(brief), passages: batch.text },
      tool: sourceTool,
      record: sourceTopicsRecord,
      label: "topic mapper (from the sources)",
      maxTokens: MAP_MAX_TOKENS,
    });
    topics.push(
      ...answer.value.topics.map((topic) => ({
        ...topic,
        evidence: topic.evidence.filter((label) => batch.labels.has(label)),
      })),
    );
  }
  return topics;
}

const topicText = (topic: { name: string; learnerCan: string }) =>
  `${topic.name}. ${topic.learnerCan}`;

interface Pair {
  readonly goal: number;
  readonly source: number;
  readonly similarity: number;
}

function pairsByMeaning(goal: readonly Listed[], sources: readonly Listed[]): Pair[] {
  const pairs = goal.flatMap((g, gi) =>
    sources.map((s, si) => ({
      goal: gi,
      source: si,
      similarity: cosine(g.embedding, s.embedding),
    })),
  );
  const ranked = pairs
    .filter((pair) => pair.similarity >= TOPIC_MERGE_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity || a.goal - b.goal || a.source - b.source);
  const usedGoal = new Set<number>();
  const usedSource = new Set<number>();
  return ranked.filter((pair) => {
    if (usedGoal.has(pair.goal) || usedSource.has(pair.source)) return false;
    usedGoal.add(pair.goal);
    usedSource.add(pair.source);
    return true;
  });
}

export function reconcile(goal: readonly Listed[], sources: readonly Listed[]) {
  const pairs = pairsByMeaning(goal, sources);
  const pairedGoal = new Map(pairs.map((pair) => [pair.goal, pair.source]));
  const pairedSource = new Set(pairs.map((pair) => pair.source));
  const topics: TopicDraft[] = [];
  const researchRequests: string[] = [];
  goal.forEach((g, gi) => {
    const si = pairedGoal.get(gi);
    const s = si === undefined ? undefined : sources[si];
    if (s === undefined) {
      researchRequests.push(topicText(g));
      return;
    }
    const otherNames = s.name.toLowerCase() === g.name.toLowerCase() ? [] : [s.name];
    topics.push({ ...g, from: "both", evidence: s.evidence, otherNames });
  });
  sources.forEach((s, si) => {
    if (!pairedSource.has(si)) topics.push({ ...s, from: "sources", otherNames: [] });
  });
  return { topics: oneTopicPerName(topics), researchRequests };
}

export function withEmbeddings(
  library: Library,
  added: readonly { readonly id: string; readonly embedding: number[] }[],
): Library {
  const byId = new Map(added.map((item) => [item.id, item.embedding]));
  return {
    ...library,
    passages: library.passages.map((passage) => ({
      ...passage,
      embedding: byId.get(passage.id) ?? passage.embedding,
    })),
  };
}

export async function mapTopics(
  brief: AtomBrief,
  given: Library,
  meter: Metered,
): Promise<TopicMap> {
  const { library, added } = await embedLibrary(given, meter);
  const open = openPassages(library);
  const byLabel = new Map(open.map((passage) => [passage.label, passage.id]));
  const [fromGoal, fromSources] = await joinCalls([
    goalPass(brief, meter),
    sourcePass(brief, open, meter),
  ]);
  const dropped: Dropped[] = [];
  const dropUnless = (ok: boolean, name: string, reason: string) => {
    if (!ok) dropped.push({ name, reason });
    return ok;
  };
  const inScope = (topic: { name: string; inScope: boolean }) =>
    dropUnless(topic.inScope, topic.name, "outside the brief's scope");
  const goalTopics = fromGoal.value.topics
    .filter(inScope)
    .map((topic) => ({ ...topic, evidence: [] }));
  const sourceTopics = fromSources
    .filter(inScope)
    .map((topic) => ({
      ...topic,
      evidence: topic.evidence.flatMap((label) => byLabel.get(label) ?? []),
    }))
    .filter((topic) => dropUnless(topic.evidence.length > 0, topic.name, "no passage teaches it"));
  const vectors = await meter.embed([...goalTopics, ...sourceTopics].map(topicText));
  const listed = (
    { name, learnerCan, type, evidence }: Omit<Listed, "embedding">,
    index: number,
  ): Listed => ({ name, learnerCan, type, evidence, embedding: vectors[index] ?? [] });
  const reconciled = reconcile(
    goalTopics.map((topic, index) => listed(topic, index)),
    sourceTopics.map((topic, index) => listed(topic, goalTopics.length + index)),
  );
  const consolidated = await consolidate(brief, reconciled.topics, meter);
  return {
    topics: consolidated.topics,
    dropped: [...dropped, ...consolidated.dropped],
    researchRequests: reconciled.researchRequests,
    passageEmbeddings: added,
  };
}
