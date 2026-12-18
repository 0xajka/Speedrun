import type { ModelRequest } from "../../types.ts";
import {
  between,
  fencedAfter,
  firstFenced,
  labelled,
  objectivesIn,
  sentencesOf,
} from "./prompt-read.ts";
import { labelledPassages } from "./topics.ts";
import { pageTopic } from "./web.ts";

const ATOM_SENTENCES = 5;

const kindOf = (sentence: string, index: number) => {
  if (index === 0) return "definition";
  if (sentence.startsWith("A common mistake with ")) return "misconception";
  if (sentence.includes("easiest to learn on a small example")) return "example";
  return "fact";
};

export const extractAtoms = (request: ModelRequest) => {
  const topic = fencedAfter(request.user, "Topic:");
  const seen = new Set<string>();
  const atoms = labelledPassages(between(request.user, "The passages for this topic:")).flatMap(
    (passage) =>
      sentencesOf(passage.text)
        .filter(
          (sentence) =>
            sentence.includes(topic) && pageTopic(sentence) === null && !seen.has(sentence),
        )
        .map((sentence) => {
          seen.add(sentence);
          return { sentence, passage: passage.label };
        }),
  );
  return {
    atoms: atoms.slice(0, ATOM_SENTENCES).map((atom, index) => ({
      statement: atom.sentence,
      kind: kindOf(atom.sentence, index),
      quote: atom.sentence,
      passage: atom.passage,
      ...notationOf(atom.sentence),
    })),
    requests: [],
  };
};

const CODE_SAMPLE = / is written like this in (HTML|CSS|JavaScript): (.+)\.$/;

function codeNotationOf(sentence: string) {
  const found = CODE_SAMPLE.exec(sentence);
  if (found === null) return {};
  return {
    notation: { format: "code", text: found[2] ?? "", language: (found[1] ?? "").toLowerCase() },
  };
}

const WORKED = /solves (.+?) in two steps: (.+?), then (.+?)\.$/;

function notationOf(sentence: string) {
  const worked = WORKED.exec(sentence);
  if (worked === null) return codeNotationOf(sentence);
  return { notation: { format: "latex", text: worked.slice(1).join(" \\\\ ") } };
}

const DRAWN = /\b(?:parts|building blocks|steps|stages|timeline|structure)\b/i;
const REAL = /^(?:what|who|where)\b/i;
const BOARD = /\b(?:worked example|formula|equation|code)\b/i;

function imageKindOf(topic: string): "real" | "drawn" | "generated" | "none" {
  if (BOARD.test(topic)) return "none";
  if (DRAWN.test(topic)) return "drawn";
  if (REAL.test(topic)) return "real";
  return "generated";
}

export const judgeAtoms = (request: ModelRequest) => ({
  verdicts: [...request.user.matchAll(/^Atom (a\d+) \(/gm)].map((match) => ({
    atom: match[1] ?? "",
    verdict: "keep",
    reason: "The quote says this in its passage.",
  })),
});

const ABBREVIATION = /(?<![\p{L}\d])[A-Z]{2,}(?![\p{L}\d])/gu;

const spelledAbbreviations = (text: string) =>
  [...new Set(text.match(ABBREVIATION) ?? [])].map((token) => ({
    text: token,
    say: [...token].join(" "),
    form: "spell",
  }));

export const buildKit = (request: ModelRequest) => {
  const topic = fencedAfter(request.user, "Topic:");
  const beats = fencedAfter(request.user, "The beats for this type, in order:")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const atoms = [...between(request.user, "The atoms:").matchAll(/^(a\d+) \($/gm)].map(
    (match) => match[1] ?? "",
  );
  return {
    beats: beats.map((beat, index) => ({
      beat,
      atoms: atoms.filter((_, atom) => atom % beats.length === index),
    })),
    otherNames: [],
    imageKind: imageKindOf(topic),
    sayAs: spelledAbbreviations(`${topic}\n${between(request.user, "The atoms:")}`),
  };
};

const TOPIC_LINE = /^Topic ([a-z][1-9]\d*): ?$/gm;
const ATOM_LINE = /^ {2}([a-z][1-9]\d*): ?$/gm;
const QUESTION_LINE = /^Question ([a-z][1-9]\d*):$/gm;

export const examineCoverage = (request: ModelRequest) => {
  const objectives = objectivesIn(
    between(request.user, "The outline objectives:", "The topics and their atoms:"),
  );
  const topics = labelled(
    between(request.user, "The topics and their atoms:", "The sealed questions:"),
    TOPIC_LINE,
  ).map((entry) => ({
    label: entry.label,
    name: firstFenced(entry.body),
    atoms: labelled(entry.body, ATOM_LINE).map((atom) => ({
      label: atom.label,
      statement: firstFenced(atom.body),
    })),
  }));
  const named = (text: string) =>
    topics.find((topic) => text.includes(topic.name)) ?? topics[0] ?? null;
  return {
    objectives: objectives.map((objective) => ({
      objective: objective.label,
      topics: [named(objective.name)?.label ?? ""].filter((label) => label !== ""),
    })),
    questions: labelled(between(request.user, "The sealed questions:"), QUESTION_LINE).map(
      (entry) => {
        const topic = named(firstFenced(entry.body));
        return {
          question: entry.label,
          inScope: true,
          answerable: topic !== null && topic.atoms.length > 0,
          atoms: topic?.atoms.map((atom) => atom.label) ?? [],
          answer: topic?.atoms[0]?.statement ?? "",
          missing: "",
        };
      },
    ),
  };
};
