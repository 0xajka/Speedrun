import type { Metered } from "../atoms/deps.ts";
import type { AtomBrief, Objective } from "../atoms/library.ts";
import { toolFor } from "../atoms/records.ts";
import { briefBlock, objectivesBlock } from "../atoms/render.ts";
import { cleanLink, domainOf } from "./page.ts";
import { askResearch, wrapUntrusted } from "./prompt.ts";
import {
  type EvidenceKind,
  type GradeRecord,
  gradeRecord,
  type PickRecord,
  type PlanRecord,
  pickRecord,
  planRecord,
  queriesRecord,
} from "./records.ts";

export interface Question {
  readonly objective: Objective;
  readonly question: string;
  readonly evidenceKind: EvidenceKind;
}

const GRADE_EXCERPT_WORDS = 600;
const PLAN_MAX_TOKENS = 6000;
const QUERIES_MAX_TOKENS = 1500;
const GRADE_MAX_TOKENS = 1500;

const planTool = toolFor("research_plan", "Research questions per outline topic", planRecord);
const queriesTool = toolFor("queries", "Web search queries for one question", queriesRecord);
const pickTool = toolFor("kept_results", "The search results worth reading", pickRecord);
const gradeTool = toolFor("grade", "Trust tier and relevance of one source", gradeRecord);

function planProblem(record: PlanRecord, objectives: readonly Objective[]): string | null {
  const known = new Set(objectives.map((objective) => objective.label));
  const unknown = record.questions.filter((item) => !known.has(item.objective));
  const asked = new Set(record.questions.map((item) => item.objective));
  const missing = objectives.filter((objective) => !asked.has(objective.label));
  const problems = [
    unknown.length > 0
      ? `unknown topics ${unknown.map((item) => item.objective).join(", ")}`
      : null,
    missing.length > 0 ? `no question for ${missing.map((item) => item.label).join(", ")}` : null,
  ].filter((problem) => problem !== null);
  return problems.length === 0 ? null : problems.join("; ");
}

const questionKey = (question: Question) =>
  `${question.objective.label}:${question.question.trim().toLowerCase().replace(/\s+/g, " ")}`;

const courseScope = (brief: AtomBrief) => briefBlock({ ...brief, audience: null }).text;

export async function planQuestions(brief: AtomBrief, meter: Metered): Promise<Question[]> {
  const answer = await askResearch(meter, {
    agent: "researchPlanner",
    prompt: "research-planner-v1.md",
    values: {
      brief: courseScope(brief),
      outline: objectivesBlock(brief.objectives).text,
    },
    tool: planTool,
    record: planRecord,
    label: "research planner",
    maxTokens: PLAN_MAX_TOKENS,
    validate: (record) => planProblem(record, brief.objectives),
  });
  const byLabel = new Map(brief.objectives.map((objective) => [objective.label, objective]));
  const questions = answer.value.questions.flatMap((item) => {
    const objective = byLabel.get(item.objective);
    return objective === undefined
      ? []
      : [{ objective, question: item.question, evidenceKind: item.evidenceKind }];
  });
  return [...new Map(questions.map((question) => [questionKey(question), question])).values()];
}

export async function writeQueries(
  brief: AtomBrief,
  question: Question,
  tried: readonly string[],
  meter: Metered,
): Promise<string[]> {
  const answer = await askResearch(meter, {
    agent: "searcher",
    prompt: "searcher-v1.md",
    values: {
      brief: courseScope(brief),
      topic: wrapUntrusted("passage", question.objective.name),
      question: wrapUntrusted("passage", question.question),
      kind: wrapUntrusted("passage", question.evidenceKind),
      tried: wrapUntrusted("passage", tried.map((query) => `- ${query}`).join("\n") || "none yet"),
    },
    tool: queriesTool,
    record: queriesRecord,
    label: "searcher",
    maxTokens: QUERIES_MAX_TOKENS,
  });
  const seen = new Set(tried.map((query) => query.trim().toLowerCase()));
  return [...new Set(answer.value.queries.map((query) => query.trim()))].filter(
    (query) => !seen.has(query.toLowerCase()),
  );
}

export interface Hit {
  readonly link: string;
  readonly title: string;
}

const hitLabel = (index: number) => `r${index + 1}`;

function pickProblem(record: PickRecord, count: number): string | null {
  const known = new Set(Array.from({ length: count }, (_, index) => hitLabel(index)));
  const unknown = record.keep.filter((label) => !known.has(label));
  return unknown.length === 0 ? null : `unknown results ${unknown.join(", ")}`;
}

export async function pickResults(
  brief: AtomBrief,
  question: Question,
  results: readonly Hit[],
  meter: Metered,
): Promise<string[]> {
  const admitted = results.flatMap((hit) => {
    const link = cleanLink(hit.link);
    return link === null ? [] : [{ ...hit, link }];
  });
  const hits = [...new Map(admitted.map((hit) => [hit.link, hit])).values()];
  if (hits.length === 0) return [];
  const listed = hits
    .map((hit, index) => `${hitLabel(index)}: ${hit.title}\n${hit.link}`)
    .join("\n\n");
  const answer = await askResearch(meter, {
    agent: "searcher",
    prompt: "searcher-pick-v1.md",
    values: {
      brief: courseScope(brief),
      topic: wrapUntrusted("passage", question.objective.name),
      question: wrapUntrusted("passage", question.question),
      kind: wrapUntrusted("passage", question.evidenceKind),
      results: wrapUntrusted("search-result", listed),
    },
    tool: pickTool,
    record: pickRecord,
    label: "searcher picks",
    maxTokens: QUERIES_MAX_TOKENS,
    validate: (record) => pickProblem(record, hits.length),
  });
  const kept = new Set(answer.value.keep);
  return hits.filter((_, index) => kept.has(hitLabel(index))).map((hit) => hit.link);
}

export interface GradeInput {
  readonly link: string;
  readonly title: string | null;
  readonly publishedAt: string | null;
  readonly text: string;
}

export async function gradePage(
  brief: AtomBrief,
  page: GradeInput,
  meter: Metered,
): Promise<GradeRecord> {
  const link = cleanLink(page.link);
  if (link === null) throw new Error("gradePage: address refused");
  const answer = await askResearch(meter, {
    agent: "sourceGrader",
    prompt: "source-grader-v1.md",
    values: {
      brief: courseScope(brief),
      source: wrapUntrusted(
        "page",
        [
          `Website: ${domainOf(link)}`,
          `Dated: ${page.publishedAt ?? "unknown"}`,
          "Title, address and opening text:",
          `${page.title ?? "(no title)"}\n${link}\n\n${page.text.split(/\s+/, GRADE_EXCERPT_WORDS).join(" ")}`,
        ].join("\n"),
      ),
    },
    tool: gradeTool,
    record: gradeRecord,
    label: "source grader",
    maxTokens: GRADE_MAX_TOKENS,
  });
  return answer.value;
}
