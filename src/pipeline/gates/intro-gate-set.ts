import { LOCKED } from "../config.ts";
import { norm } from "../course/term-variants.ts";
import { groupByOverviewRole } from "../course/tiers.ts";
import { gateResult } from "./gate-result.ts";
import { checkOverviewCases } from "./intro-no-examples.ts";
import { type IntroRow, namesRow, overviewSentences } from "./intro-rows.ts";
import { countWords, paragraphsOf, phraseMatcher, spokenTextOnly } from "./text.ts";
import type { GateResult } from "./types.ts";

interface IntroGateInput {
  script: string;
  declaredCases: readonly string[];
  lessonOwnTerm: string;
  lessonRows: readonly IntroRow[];
  otherLessonRows: readonly IntroRow[];
  requiresCorrection: boolean;
  caseKeywords: ReadonlySet<string>;
}

function check(name: string, findings: string[], remedy: string): GateResult {
  return gateResult(
    name,
    !findings.length,
    findings.length ? remedy : "Overview meets this requirement.",
    findings,
  );
}

function missingFrom(body: string, rows: readonly IntroRow[]) {
  return rows.flatMap((row) => (namesRow(body, row) ? [] : [row.term]));
}

function paragraphCheck(input: IntroGateInput, members: readonly IntroRow[]) {
  const blocks = paragraphsOf(input.script);
  const count = input.requiresCorrection ? 5 : 4;
  const absent = missingFrom(norm(blocks[1] ?? ""), members);
  const issues: string[] = [];
  if (blocks.length !== count)
    issues.push(`Expected ${count} paragraphs, received ${blocks.length}.`);
  if (absent.length) issues.push(`Missing from paragraph two: ${absent.join(", ")}.`);
  if (issues.length)
    issues.push(
      ...blocks.map((text, i) => `${i + 1} (${countWords(text)} words) “${text.slice(0, 60)}”`),
    );
  return check(
    "overviewStructure",
    issues,
    `Use ${count} paragraphs. Keep all member descriptions together in the second.`,
  );
}

function sentenceChecks(script: string, members: readonly IntroRow[]) {
  const verbose: string[] = [];
  const crowded: string[] = [];
  const limit = LOCKED.introSentenceMaxWords;
  for (const text of overviewSentences(script)) {
    const snippet = text.slice(0, 120);
    const words = countWords(text);
    if (words > limit) verbose.push(`${words} words in “${snippet}”`);
    const line = norm(text);
    const present = members.flatMap((row) => (namesRow(line, row) ? [row.term] : []));
    if (present.length > 2) crowded.push(`${present.join(", ")} in “${snippet}”`);
  }
  return [
    check("overviewBrevity", verbose, `Keep each sentence within ${limit} words.`),
    check("overviewPairLimit", crowded, "Split lists so a sentence mentions at most two members."),
  ];
}

function excludedTopics(rows: readonly IntroRow[], allowed: string[], body: string) {
  const reserved = allowed.map(norm);
  const matches = new Set<string>();
  function foreign(label: string) {
    const phrase = norm(label);
    if (!phrase.includes(" ")) return false;
    if (reserved.some((term) => phrase.includes(term) || term.includes(phrase))) return false;
    return phraseMatcher(label).test(body);
  }
  for (const row of rows) if (row.names.some(foreign)) matches.add(row.term);
  return Array.from(matches);
}

export function checkOverview(input: IntroGateInput): GateResult[] {
  const { members, ancestors, below } = groupByOverviewRole(input.lessonRows);
  const outline = members.flatMap((row) => row.names);
  const allowed = [
    input.lessonOwnTerm,
    ...outline,
    ...ancestors.flatMap((row) => row.names),
  ].filter(Boolean);
  const body = norm(spokenTextOnly(input.script));
  const phrases = outline.map(norm);
  const nested = below.flatMap((row) => {
    if (!namesRow(body, row)) return [];
    const embedded = row.names.some((alias) =>
      phrases.some((label) => label.includes(norm(alias))),
    );
    return embedded ? [] : [row.term];
  });
  return [
    check("overviewRoster", missingFrom(body, members), "Give each listed member a spoken name."),
    check("overviewGranularity", nested, "Save subtypes for their own clips."),
    checkOverviewCases(input.script, input.declaredCases, allowed, input.caseKeywords),
    ...sentenceChecks(input.script, members),
    paragraphCheck(input, members),
    check(
      "introOtherLessonTerms",
      excludedTopics(input.otherLessonRows, allowed, body),
      "Keep specialist vocabulary within the current lesson.",
    ),
  ];
}
