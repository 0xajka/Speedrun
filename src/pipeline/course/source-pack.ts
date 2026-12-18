import { suppliedLimit } from "../prompts/assessment/limit.ts";
import { lessonOf, lessonOfTopic, topicOf } from "./cells.ts";
import type { Course, CourseTopic } from "./types.ts";

export type PackScope = "concept" | "lesson";
export type ExampleRole = "anchor" | "near-miss";

export interface SourceClaim {
  text: string;
  scope: PackScope;
}

export interface SourceExample {
  entity: string;
  role: ExampleRole;
}

export interface SourcePack {
  lessonId: string;
  scope: PackScope;
  conceptTerm: string | null;
  misconceptions: string[];
  claims: SourceClaim[];
  examples: SourceExample[];
  boundary: string[];
}

export const SOURCE_BOOK = "course file";

const definitionClaim = (topic: CourseTopic): string =>
  `${topic.term} (definition): ${topic.definition}`;

function withoutRepeatedClaims(claims: SourceClaim[]): SourceClaim[] {
  const seen = new Set<string>();
  return claims.filter((claim) => {
    const key = claim.text.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function closingEvidence(
  course: Course,
  topic: CourseTopic,
  supportedLimitsOnly: boolean,
): Pick<SourcePack, "examples" | "boundary" | "misconceptions"> {
  const beat = topic.closing;
  if (beat.mode === "misrule") {
    return { examples: [], boundary: [], misconceptions: [beat.mistakenBelief] };
  }
  if (beat.mode === "bound") {
    const limit = supportedLimitsOnly ? suppliedLimit(topic) : beat.scopeLimit;
    return {
      examples: [],
      boundary: limit === null ? [] : [`Limiting case for ${topic.term}: ${limit}`],
      misconceptions: [],
    };
  }
  const partner = topicOf(course, beat.compareWith);
  return {
    examples: partner.example ? [{ entity: partner.example.label, role: "near-miss" }] : [],
    boundary: [
      `${topic.term} versus ${partner.term} (${partner.definition}): ${beat.decidingProperty}`,
    ],
    misconceptions: [],
  };
}

export function topicPack(
  course: Course,
  topicId: string,
  supportedLimitsOnly = false,
): SourcePack {
  const topic = topicOf(course, topicId);
  const lesson = lessonOfTopic(course, topicId);
  const claims = withoutRepeatedClaims([
    { text: definitionClaim(topic), scope: "concept" },
    ...topic.atoms.map((text): SourceClaim => ({ text, scope: "concept" })),
    ...lesson.atoms.map((text): SourceClaim => ({ text, scope: "lesson" })),
  ]);
  const anchor: SourceExample[] = topic.example
    ? [{ entity: `${topic.example.label} — ${topic.example.why}`, role: "anchor" }]
    : [];
  const material = closingEvidence(course, topic, supportedLimitsOnly);
  return {
    lessonId: lesson.id,
    scope: "concept",
    conceptTerm: topic.term,
    misconceptions: material.misconceptions,
    claims,
    examples: [...anchor, ...material.examples],
    boundary: material.boundary,
  };
}

export function lessonPack(course: Course, lessonId: string): SourcePack {
  const lesson = lessonOf(course, lessonId);
  return {
    lessonId: lesson.id,
    scope: "lesson",
    conceptTerm: null,
    misconceptions: lesson.introMisconception ? [lesson.introMisconception] : [],
    claims: [lesson.statement, ...lesson.atoms, ...lesson.topics.map(definitionClaim)].map(
      (text): SourceClaim => ({ text, scope: "lesson" }),
    ),
    examples: [],
    boundary: [],
  };
}
