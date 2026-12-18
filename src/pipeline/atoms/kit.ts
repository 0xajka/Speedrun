import { askAgent } from "./ask.ts";
import type { Metered } from "./deps.ts";
import { BEATS } from "./mapping/beats.ts";
import { PromptBlock, prompt } from "./prompt.ts";
import {
  type IMAGE_KINDS_FOR_KIT,
  type KitRecord,
  kitRecord,
  type SAY_AS_FORMS,
  toolFor,
} from "./records.ts";
import { topicBlock } from "./render.ts";
import type { TopicType } from "./topics.ts";

export { BEATS };

export interface KitAtom {
  readonly id: string;
  readonly kind: string;
  readonly statement: string;
  readonly quote: string;
}

export interface KitTopic {
  readonly name: string;
  readonly learnerCan: string;
  readonly type: TopicType;
  readonly otherNames: readonly string[];
}

export interface Kit {
  readonly type: TopicType;
  readonly beats: readonly { readonly beat: string; readonly atomIds: readonly string[] }[];
  readonly otherNames: readonly string[];
  readonly imageKind: (typeof IMAGE_KINDS_FOR_KIT)[number];
  readonly sayAs: readonly {
    readonly text: string;
    readonly say: string;
    readonly form: (typeof SAY_AS_FORMS)[number];
    readonly source: "model";
  }[];
  readonly exhibits: readonly never[];
}

const KIT_MAX_TOKENS = 4000;
const kitTool = toolFor("kit", "The teaching kit for one topic", kitRecord);
const label = (index: number) => `a${index + 1}`;

export function kitProblem(record: KitRecord, type: TopicType, atomCount: number): string | null {
  const wanted = BEATS[type];
  const named = record.beats.map((beat) => beat.beat);
  const known = new Set(Array.from({ length: atomCount }, (_, index) => label(index)));
  const problems = [
    named.length === wanted.length && wanted.every((beat) => named.includes(beat))
      ? null
      : `the beats must be exactly: ${wanted.join(", ")}`,
    record.beats.every((beat) => beat.atoms.every((atom) => known.has(atom)))
      ? null
      : "a beat refers to an unlisted atom",
  ].filter((problem) => problem !== null);
  return problems.length === 0 ? null : problems.join("; ");
}

const mentions = (atoms: readonly KitAtom[], text: string) =>
  atoms.some((atom) =>
    `${atom.statement} ${atom.quote}`.toLowerCase().includes(text.trim().toLowerCase()),
  );

export async function buildKit(
  topic: KitTopic,
  atoms: readonly KitAtom[],
  meter: Metered,
): Promise<Kit> {
  const list = PromptBlock.join(
    atoms.map(
      (atom, index) => prompt`a${index + 1} (${atom.kind}):
${atom.statement}`,
    ),
    "\n",
  );
  const answer = await askAgent(meter, {
    agent: "kitBuilder",
    prompt: "kit-builder-v1.md",
    values: {
      topic: topicBlock(topic),
      beats: prompt`${BEATS[topic.type].join("\n")}`,
      atoms: list,
    },
    tool: kitTool,
    record: kitRecord,
    label: `kit builder (${topic.type})`,
    maxTokens: KIT_MAX_TOKENS,
    validate: (record) => kitProblem(record, topic.type, atoms.length),
  });
  const idOf = (name: string) => atoms[Number(name.slice(1)) - 1]?.id ?? "";
  const otherNames = [
    ...new Set([
      ...topic.otherNames,
      ...answer.value.otherNames.filter((name) => mentions(atoms, name)),
    ]),
  ].filter((name) => name.toLowerCase() !== topic.name.toLowerCase());
  return {
    type: topic.type,
    beats: BEATS[topic.type].map((beat) => ({
      beat,
      atomIds: (answer.value.beats.find((item) => item.beat === beat)?.atoms ?? []).map(idOf),
    })),
    otherNames,
    imageKind: answer.value.imageKind,
    sayAs: answer.value.sayAs
      .filter((entry) => mentions(atoms, entry.text))
      .map((entry) => ({ ...entry, source: "model" as const })),
    exhibits: [],
  };
}
