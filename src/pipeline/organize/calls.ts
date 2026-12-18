import { askAgent } from "../atoms/ask.ts";
import type { Metered } from "../atoms/deps.ts";
import type { AtomBrief } from "../atoms/library.ts";
import { PromptBlock, prompt } from "../atoms/prompt.ts";
import { briefBlock, objectivesBlock } from "../atoms/render.ts";
import type { LoopChoice } from "./loops.ts";
import {
  type CoherenceRecord,
  coherenceRecord,
  loopRecord,
  type PackRecord,
  packRecord,
  softLinksRecord,
  splitRecord,
  TOOLS,
} from "./records.ts";
import { boardSecondsOfTopic, fitsInLesson } from "./size.ts";
import type { Need, OrganizedUnit, PlacedTopic } from "./types.ts";

const MAX_TOKENS = 8000;
const labelOf = (index: number) => `t${index + 1}`;
const indexOf = (label: string) => Number(label.slice(1)) - 1;

const boardNote = (topic: PlacedTopic) =>
  topic.atoms.some((atom) => atom.notation) ? ` (board, +${boardSecondsOfTopic(topic)} s)` : "";

function topicLine(topic: PlacedTopic, index: number) {
  return prompt`${PromptBlock.reference(labelOf(index))}. ${topic.name}
The learner can: ${topic.learnerCan}
Type: ${topic.type}${boardNote(topic)}`;
}

const topicsBlock = (topics: readonly PlacedTopic[]) =>
  PromptBlock.join(topics.map(topicLine), "\n\n");

function knownLabels(count: number, labels: readonly string[]) {
  return labels.find((label) => !/^t[1-9]\d*$/.test(label) || indexOf(label) >= count) ?? null;
}

export async function askSplit(brief: AtomBrief, topic: PlacedTopic, meter: Metered) {
  const atomLabel = (index: number) => `a${index + 1}`;
  const atoms = PromptBlock.join(
    topic.atoms.map(
      (atom, index) => prompt`${PromptBlock.reference(atomLabel(index))}. ${atom.statement}`,
    ),
    "\n",
  );
  const answer = await askAgent(meter, {
    agent: "organizer",
    liveOnly: true,
    promptFolder: "organize",
    prompt: "organizer-split-v1.md",
    values: { brief: briefBlock(brief), topic: topicLine(topic, 0), atoms },
    tool: TOOLS.split,
    record: splitRecord,
    label: "organizer (split)",
    maxTokens: MAX_TOKENS,
    validate: (record) => {
      const given = record.parts.flatMap((part) => part.atoms);
      const all = topic.atoms.map((_atom, index) => atomLabel(index));
      if (record.parts.length < 2) return "a split needs two parts or more";
      if (record.parts.some((part) => part.atoms.length === 0)) return "a part holds no facts";
      if (given.length !== all.length || !all.every((label) => given.includes(label)))
        return "every fact must go to exactly one part";
      return null;
    },
  });
  return answer.value.parts.map((part) => ({
    ...part,
    atoms: part.atoms
      .map((label) => topic.atoms[Number(label.slice(1)) - 1])
      .flatMap((a) => a ?? []),
  }));
}

export async function askSoftLinks(
  brief: AtomBrief,
  topics: readonly PlacedTopic[],
  hard: readonly Need[],
  meter: Metered,
): Promise<Need[]> {
  const label = new Map(topics.map((topic, index) => [topic.id, labelOf(index)]));
  const known = hard.flatMap((need) => {
    const topic = label.get(need.topic);
    const needs = label.get(need.needs);
    return topic && needs ? [`${topic} needs ${needs}`] : [];
  });
  const answer = await askAgent(meter, {
    agent: "organizer",
    liveOnly: true,
    promptFolder: "organize",
    prompt: "organizer-links-v1.md",
    values: {
      brief: briefBlock(brief),
      topics: topicsBlock(topics),
      links: PromptBlock.join(
        (known.length === 0 ? ["none"] : known).map((line) => prompt`${line}`),
        "\n",
      ),
    },
    tool: TOOLS.links,
    record: softLinksRecord,
    label: "organizer (links)",
    maxTokens: MAX_TOKENS,
    validate: (record) => {
      const wrong = knownLabels(
        topics.length,
        record.links.flatMap((l) => [l.topic, l.needs]),
      );
      if (wrong !== null) return `${wrong} is not a topic`;
      return record.links.some((l) => l.topic === l.needs) ? "a topic cannot need itself" : null;
    },
  });
  return answer.value.links.flatMap((link) => {
    const topic = topics[indexOf(link.topic)];
    const needs = topics[indexOf(link.needs)];
    return topic && needs
      ? [{ topic: topic.id, needs: needs.id, hard: false, reason: link.reason, terms: [] }]
      : [];
  });
}

export function loopDecider(brief: AtomBrief, meter: Metered) {
  return async (pair: readonly [PlacedTopic, PlacedTopic]): Promise<LoopChoice> => {
    const detail = (topic: PlacedTopic, index: number) =>
      PromptBlock.join(
        [topicLine(topic, index), ...topic.atoms.map((atom) => prompt`- ${atom.statement}`)],
        "\n",
      );
    const answer = await askAgent(meter, {
      agent: "organizer",
      liveOnly: true,
      promptFolder: "organize",
      prompt: "organizer-loop-v1.md",
      values: {
        brief: briefBlock(brief),
        first: detail(pair[0], 0),
        second: detail(pair[1], 1),
      },
      tool: TOOLS.loop,
      record: loopRecord,
      label: "organizer (loop)",
      maxTokens: MAX_TOKENS,
    });
    return answer.value;
  };
}

function packProblem(ordered: readonly PlacedTopic[], record: PackRecord): string | null {
  const lessons = record.units.flatMap((unit) => unit.lessons);
  const given = lessons.flatMap((lesson) => lesson.topics);
  const wrong = knownLabels(ordered.length, given);
  if (wrong !== null) return `${wrong} is not a topic`;
  if (given.join(",") !== ordered.map((_t, i) => labelOf(i)).join(","))
    return "every topic must appear once, in the given order";
  if (record.units.some((unit) => unit.lessons.length === 0)) return "a unit has no lessons";
  if (lessons.some((lesson) => lesson.topics.length === 0)) return "a lesson has no topics";
  const heavy = lessons.find(
    (lesson) => !fitsInLesson(lesson.topics.flatMap((label) => ordered[indexOf(label)] ?? [])),
  );
  return heavy === undefined
    ? null
    : `lesson "${heavy.title}" is longer than five topics or three minutes with its recap`;
}

export async function askPack(
  brief: AtomBrief,
  ordered: readonly PlacedTopic[],
  problems: readonly string[],
  meter: Metered,
): Promise<OrganizedUnit[]> {
  const answer = await askAgent(meter, {
    agent: "organizer",
    liveOnly: true,
    promptFolder: "organize",
    prompt: "organizer-pack-v1.md",
    values: {
      brief: briefBlock(brief),
      outline: objectivesBlock(brief.objectives),
      topics: topicsBlock(ordered),
      problems: PromptBlock.join(
        (problems.length === 0 ? ["none"] : problems).map((line) => prompt`${line}`),
        "\n",
      ),
    },
    tool: TOOLS.pack,
    record: packRecord,
    label: "organizer (pack)",
    maxTokens: MAX_TOKENS,
    validate: (record) => packProblem(ordered, record),
  });
  return answer.value.units.map((unit) => ({
    title: unit.title,
    lessons: unit.lessons.map((lesson) => ({
      title: lesson.title,
      bigIdea: lesson.bigIdea,
      topics: lesson.topics.flatMap((label) => ordered[indexOf(label)]?.id ?? []),
    })),
  }));
}

export async function askCoherence(
  brief: AtomBrief,
  units: readonly OrganizedUnit[],
  names: ReadonlyMap<string, string>,
  meter: Metered,
): Promise<CoherenceRecord["problems"]> {
  let lessonNumber = 0;
  const outline = PromptBlock.join(
    units.map((unit, u) =>
      PromptBlock.join(
        [
          prompt`Unit ${u + 1}: ${unit.title}`,
          ...unit.lessons.map((lesson) => {
            lessonNumber += 1;
            const topics = lesson.topics.map((id) => names.get(id) ?? id).join("; ");
            return prompt`Lesson ${lessonNumber}: ${lesson.title}
Big idea: ${lesson.bigIdea}
Topics: ${topics}`;
          }),
        ],
        "\n\n",
      ),
    ),
    "\n\n",
  );
  const count = lessonNumber;
  const answer = await askAgent(meter, {
    agent: "coherenceReviewer",
    liveOnly: true,
    promptFolder: "organize",
    prompt: "coherence-reviewer-v1.md",
    values: { brief: briefBlock(brief), outline },
    tool: TOOLS.coherence,
    record: coherenceRecord,
    label: "coherence reviewer",
    maxTokens: MAX_TOKENS,
    validate: (record) =>
      record.problems.some((problem) => problem.lesson > count) ? "no such lesson" : null,
  });
  return answer.value.problems;
}
