import { capitalizeInitial } from "../../../display/initial.ts";
import type { ModelRequest } from "../../types.ts";
import { fencedAfter, fencedBlocks } from "./prompt-read.ts";

const CASE_METADATA = '<!-- lea-cases {"examples": []} -->';
const SPOKEN_NAME = "Open the last paragraph with this subject: ";

function conceptTerm(user: string): string {
  const concept = fencedAfter(user, "## Skill to teach");
  const term = /"term": "((?:[^"\\]|\\.)*)"/.exec(concept)?.[1];
  const title = /"title": "((?:[^"\\]|\\.)*)"/.exec(concept)?.[1];
  return JSON.parse(`"${term ?? title ?? "this idea"}"`);
}

function spokenName(user: string): string {
  return user.includes(SPOKEN_NAME) ? fencedAfter(user, SPOKEN_NAME) : conceptTerm(user);
}

function extractFacts(user: string): string[] {
  const extract = fencedBlocks(user).find((block) =>
    block.text.startsWith("**Supported statements"),
  );
  const facts = (extract?.text ?? "")
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) =>
      line
        .slice(2)
        .replace(/^.*?\(definition\): /, "")
        .trim(),
    );
  return [...new Set(facts)];
}

const EXAMPLE_FACT = /easiest to learn on a small example/;
const MISTAKE_FACT = /^A common mistake with /;

const pick = (facts: readonly string[], pattern: RegExp) =>
  facts.find((fact) => pattern.test(fact)) ?? null;

function aboutIt(fact: string, name: string): string {
  const said = fact.replaceAll(name, "it");
  return capitalizeInitial(said);
}

function lessonMembers(user: string): string[] {
  const lesson: unknown = JSON.parse(fencedAfter(user, "## LESSON"));
  if (typeof lesson !== "object" || lesson === null || !("members" in lesson)) return [];
  const { members } = lesson;
  return Array.isArray(members) ? members.filter((name) => typeof name === "string") : [];
}

function writeRoadmap(user: string): string {
  return [
    "You have now met each of these ideas, so here is a short look back at how they fit.",
    lessonMembers(user)
      .map((name) => `${name} shows how its parts fit together.`)
      .join(" "),
    "They differ in what they ask of you, from seeing the parts to using them well.",
    "Together they give you one clear picture of the whole subject from start to finish.",
    CASE_METADATA,
  ].join("\n\n");
}

export const writeScript = (request: ModelRequest): string =>
  request.user.includes("## ROADMAP TIER") ? writeRoadmap(request.user) : writeTopic(request);

const writeTopic = (request: ModelRequest): string => {
  const name = spokenName(request.user);
  const facts = extractFacts(request.user);
  const first = facts[0] ?? `${name} has a clear purpose and a small set of parts.`;
  const example =
    pick(facts, EXAMPLE_FACT) ?? `${name} is easiest to learn on a small example first.`;
  const mistake =
    pick(facts, MISTAKE_FACT) ?? `A common mistake with ${name} is to copy the steps.`;
  const second = facts.find((fact) => fact !== first && fact !== example && fact !== mistake);
  return [
    [first, second === undefined ? "" : aboutIt(second, name)].filter(Boolean).join(" "),
    aboutIt(example, name),
    `${name} might seem like instructions to copy. ${aboutIt(mistake, name)}`,
    CASE_METADATA,
  ].join("\n\n");
};

export const editScript = (request: ModelRequest): string =>
  `${fencedAfter(request.user, "SCRIPT:").replace(/\n*lea-cases \{.*\}\s*$/s, "")}\n\n${CASE_METADATA}`;
