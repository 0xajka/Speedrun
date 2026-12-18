import { LOCKED } from "../config.ts";
import type { CellKind } from "../course/types.ts";
import { TOPIC_BEATS } from "./beat-spacing.ts";
import { gateResult } from "./gate-result.ts";
import { countWords, splitOnTerminators } from "./text.ts";
import type { GateResult } from "./types.ts";

const QUOTE_LENGTH = 60;

const PATTERN_RULES: ReadonlyArray<{ gate: string; re: RegExp; label: string }> = [
  { gate: "houseSemicolon", re: /;/, label: "semicolon" },
  { gate: "houseDash", re: /[—–]|\s-\s|--/, label: "dash" },
  {
    gate: "houseViewerNarration",
    re: /\b(think of|picture|imagine)\b/i,
    label: "think of/picture/imagine",
  },
  { gate: "houseMostPeople", re: /\bmost people\b/i, label: "most people" },
  {
    gate: "houseContrastNegation",
    re: /\b(isn't|is not|aren't|are not)\b[^.]{0,70}[,.] (it's|it is|they're|they are)\b/i,
    label: "contrast-negation",
  },
];

function patternGates(text: string): GateResult[] {
  return PATTERN_RULES.map(({ gate, re, label }) => {
    const match = text.match(re);
    return gateResult(gate, match === null, match ? label : "clean", match ? [match[0]] : []);
  });
}

function sentenceLengthGate(text: string): GateResult {
  const long = splitOnTerminators(text)
    .filter((sentence) => countWords(sentence) > LOCKED.topicSentenceMaxWords)
    .map(
      (sentence) => `long sentence (${countWords(sentence)}w): ${sentence.slice(0, QUOTE_LENGTH)}`,
    );
  return gateResult(
    "houseSentenceLength",
    long.length === 0,
    long.length
      ? `Sentences exceeding the ${LOCKED.topicSentenceMaxWords}-word limit: ${long.length}`
      : "clean",
    long,
  );
}

function topicShapeGates(text: string): GateResult[] {
  const paragraphs = text.split("\n\n").filter((p) => p.trim()).length;
  const words = countWords(text);
  return [
    gateResult(
      "houseParagraphs",
      paragraphs === TOPIC_BEATS,
      paragraphs === TOPIC_BEATS ? "3 paragraphs" : `${paragraphs} paragraphs`,
    ),
    gateResult(
      "houseWordCount",
      words <= LOCKED.topicBand.cap,
      `${words} words (cap ${LOCKED.topicBand.cap})`,
    ),
  ];
}

export function houseLint(script: string, kind: CellKind): GateResult[] {
  const text = script.trim();
  return [
    ...patternGates(text),
    sentenceLengthGate(text),
    ...(kind === "topic" ? topicShapeGates(text) : []),
  ];
}
