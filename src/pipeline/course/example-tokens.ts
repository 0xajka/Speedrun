import { norm } from "./term-variants.ts";
import type { Course } from "./types.ts";

const EDGE_PUNCTUATION = /^[^a-z0-9]+|[^a-z0-9]+$/gi;
const POSSESSIVE = /['’]s$/;
const LOWERCASE_WORD = /^[a-z]{2,}$/;
const PROPER_NOUN = /^[A-Z][a-z]{3,}$/;
const WHITESPACE_RUN = /\s+/;

const tokensByCourse = new WeakMap<Course, ReadonlySet<string>>();

export function cleanToken(token: string): string {
  return token.replace(EDGE_PUNCTUATION, "").replace(POSSESSIVE, "");
}

function courseProse(course: Course): string[] {
  return [...course.lessonById.values()].flatMap((lesson) => [
    lesson.statement,
    ...lesson.atoms,
    ...lesson.topics.flatMap((topic) => [
      topic.definition,
      ...topic.atoms,
      topic.example?.why ?? "",
    ]),
  ]);
}

function lowercaseWords(course: Course): Set<string> {
  const words = new Set<string>();
  for (const token of courseProse(course).join(" ").split(WHITESPACE_RUN)) {
    const word = cleanToken(token);
    if (LOWERCASE_WORD.test(word)) words.add(word);
  }
  return words;
}

export function courseExampleTokens(course: Course): ReadonlySet<string> {
  const cached = tokensByCourse.get(course);
  if (cached) return cached;
  const lower = lowercaseWords(course);
  const glossaryWords = new Set(course.glossary.flatMap((term) => norm(term).split(" ")));
  const tokens = new Set<string>();
  for (const topic of course.topicById.values()) {
    for (const token of (topic.example?.label ?? "").split(WHITESPACE_RUN)) {
      const word = cleanToken(token);
      if (!PROPER_NOUN.test(word)) continue;
      const lowered = word.toLowerCase();
      if (!lower.has(lowered) && !glossaryWords.has(lowered)) tokens.add(lowered);
    }
  }
  tokensByCourse.set(course, tokens);
  return tokens;
}
