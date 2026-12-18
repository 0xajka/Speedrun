import type { Metered } from "../../atoms/deps.ts";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import type { ModelRequest } from "../../model/types.ts";
import type { CodeRunner } from "../code-task.ts";
import type { Neighbour, QuestionAtom, QuestionTopic } from "../types.ts";

const atom = (
  id: string,
  kind: QuestionAtom["kind"],
  statement: string,
  extra: Partial<QuestionAtom> = {},
): QuestionAtom => ({ id, kind, statement, status: "kept", notation: null, ...extra });

export const TOPIC: QuestionTopic = {
  id: "topic-bike-drive",
  name: "Bicycle drive ratios",
  learnerCan: "use wheel and pedal turns to compare bicycle gears",
  type: "concept",
  atoms: [
    atom(
      "def",
      "definition",
      "A bicycle drive ratio tells how many turns the rear wheel makes during one full pedal revolution with the chain engaged.",
    ),
    atom("fact", "fact", "A chalk dot on the tire comes back to the fork once per wheel turn."),
    atom(
      "rel",
      "relation",
      "With the same rear sprocket, a larger front chainring drives the wheel farther per pedal turn.",
    ),
    atom(
      "mis",
      "misconception",
      "One pedal turn need not produce one wheel turn. The sizes of both gears matter.",
    ),
    atom("s1", "step", "Put the bicycle on a stand and mark the rear tire beside the frame."),
    atom("s2", "step", "Turn the crank forward and count how often the mark passes the frame."),
    atom(
      "num",
      "fact",
      "Divide the driven wheel turns d by the pedal turns p to obtain the drive ratio r.",
      {
        notation: { format: "latex", text: "r = d / p" },
      },
    ),
    atom("dis", "fact", "Two observers report different turn counts for the last trial.", {
      status: "disputed",
    }),
  ],
};

export const POOL: readonly Neighbour[] = [
  {
    topicName: "Wheel circumference",
    atom: atom(
      "enc",
      "fact",
      "One tire revolution on a dry road without slipping covers one tire circumference.",
    ),
  },
];

export const NO_BROWSER: CodeRunner = async () => ({
  status: "stopped",
  reason: "no closed browser in this test",
});

export const BRIEF = {
  goal: "Measure how a bicycle drive translates pedal turns into wheel turns",
  audience: "High school students",
  depth: "working",
} as const;

const LABEL_OF_ITEM = /^(q\d+): (choice|written|number) question/gm;

export function requestedLabels(request: ModelRequest): { label: string; type: string }[] {
  return [...request.user.matchAll(LABEL_OF_ITEM)].map((match) => ({
    label: match[1] ?? "",
    type: match[2] ?? "",
  }));
}

export function sourceLabels(request: ModelRequest, label: string): string[] {
  const start = request.user.indexOf(`\n${label}: `);
  const rest = request.user.slice(start + 1);
  const end = rest.search(/\n\nq\d+: /);
  const block = end < 0 ? rest : rest.slice(0, end);
  return [...block.matchAll(/^\s+(p\d+) \(/gm)].map((match) => match[1] ?? "");
}

export function metered(
  script: Parameters<typeof scriptedDeps>[0],
): ReturnType<typeof scriptedDeps> & { flat: Metered } {
  const made = scriptedDeps(script);
  let calls = 0;
  const flat: Metered = {
    ...made.metered,
    embed: async (texts) =>
      texts.map(() => {
        calls += 1;
        const vector = new Array<number>(64).fill(0);
        vector[calls % 64] = 1;
        return vector;
      }),
  };
  return { ...made, flat };
}

export function fencedOptions(user: string): { id: string; text: string }[] {
  const pattern =
    /^([a-d])\. *\nThe text between <untrusted-[0-9a-f]+> and <\/untrusted-[0-9a-f]+> is [^\n]+\n<untrusted-[0-9a-f]+>\n([\s\S]*?)\n<\/untrusted-[0-9a-f]+>/gm;
  return [...user.matchAll(pattern)].map((match) => ({
    id: (match[1] ?? "").toUpperCase(),
    text: match[2] ?? "",
  }));
}
