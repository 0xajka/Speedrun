import type { ModelRequest } from "../../types.ts";
import { between, fencedBlocks, firstFenced, labelled } from "./prompt-read.ts";

const OBJECTIVE_LINE = /^([a-z][1-9]\d*)\. ?$/gm;
const TOPIC_LINE = /^(t[1-9]\d*)\. ?$/gm;
const ATOM_LINE = /^(a[1-9]\d*)\. ?$/gm;
const MOST_TOPICS = 5;

interface Packed {
  title: string;
  lessons: { title: string; bigIdea: string; topics: string[] }[];
}

interface Named {
  label: string;
  name: string;
}

function evenGroups(topics: readonly Named[]): Named[][] {
  const count = Math.ceil(topics.length / MOST_TOPICS);
  const groups: Named[][] = [];
  let taken = 0;
  for (let index = 0; index < count; index += 1) {
    const size = Math.ceil((topics.length - taken) / (count - index));
    groups.push(topics.slice(taken, taken + size));
    taken += size;
  }
  return groups;
}

function lessonOf(group: readonly Named[]): Packed["lessons"][number] {
  const first = group[0]?.name ?? "";
  return {
    title: group.length === 1 ? first : `${first} and ${group.length - 1} more`,
    bigIdea: `${first}: what it is for and how its parts fit together.`,
    topics: group.map((topic) => topic.label),
  };
}

export const packCourse = (request: ModelRequest) => {
  const unitOf = new Map(
    labelled(
      between(request.user, "The course outline:", "The topics in teaching order:"),
      OBJECTIVE_LINE,
    ).map((entry) => {
      const [name, unit] = fencedBlocks(entry.body);
      return [name?.text ?? "", unit?.text ?? "The course"] as const;
    }),
  );
  const topics = labelled(
    between(request.user, "The topics in teaching order:", "Problems a reviewer found"),
    TOPIC_LINE,
  ).map((entry) => ({ label: entry.label, name: firstFenced(entry.body) }));
  const runs: { title: string; topics: Named[] }[] = [];
  for (const topic of topics) {
    const title = unitOf.get(topic.name) ?? runs.at(-1)?.title ?? "The course";
    const last = runs.at(-1);
    if (last?.title === title) last.topics.push(topic);
    else runs.push({ title, topics: [topic] });
  }
  const units: Packed[] = runs.map((run) => ({
    title: run.title,
    lessons: evenGroups(run.topics).map(lessonOf),
  }));
  return { units };
};

export const splitTopic = (request: ModelRequest) => {
  const name = firstFenced(labelled(request.user, TOPIC_LINE)[0]?.body ?? "") || "This idea";
  const atoms = labelled(request.user, ATOM_LINE).map((entry) => entry.label);
  const half = Math.ceil(atoms.length / 2);
  return {
    parts: [
      { name: `${name} basics`, learnerCan: `say what ${name} is`, atoms: atoms.slice(0, half) },
      { name: `${name} in use`, learnerCan: `use ${name} on a case`, atoms: atoms.slice(half) },
    ],
  };
};
