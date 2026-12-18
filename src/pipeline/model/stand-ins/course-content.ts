import type { CourseOutline } from "../../scoping/records.ts";

const SUBJECT_MAX_CHARS = 60;
const LEADING_WANT =
  /^(?:i\s+)?(?:(?:want|need|would\s+like|wish|plan|hope)\s+to\s+)?(?:learn(?:\s+about)?|study|understand|master|pass|know|get\s+better\s+at)\s+/i;
const LEADING_TO = /^to\s+/i;
const LEADING_SCOPE = /^(?:the\s+)?(?:basics|fundamentals|essentials|foundations)\s+of\s+/i;
const TRAILING_PURPOSE = /\s+(?:for|so that|so|in order to|because)\s+.*$/i;
const LEADING_I_WANT = /^i\s+(?:want|need|would\s+like|wish)\s+to\s+/i;
const TRAILING_PUNCTUATION = /[\s.!?,;:]+$/;
const KNOWS_BASICS = /basic|some|intermediate|advanced|already|familiar|know/i;
const THOROUGH = /thorough|deep|detail|complete|full|everything/i;

export function standInSubject(goal: string): string {
  const trimmed = goal.trim().replace(TRAILING_PUNCTUATION, "");
  const stripped = trimmed
    .replace(LEADING_WANT, "")
    .replace(LEADING_I_WANT, "")
    .replace(LEADING_TO, "")
    .replace(LEADING_SCOPE, "")
    .replace(TRAILING_PURPOSE, "")
    .trim();
  const subject = stripped.length > 0 ? stripped : trimmed;
  if (subject.length <= SUBJECT_MAX_CHARS) return subject;
  const cut = subject.slice(0, SUBJECT_MAX_CHARS);
  const space = cut.lastIndexOf(" ");
  return (space > 20 ? cut.slice(0, space) : cut).trim();
}

export function standInOutline(goal: string, answers: readonly string[]): CourseOutline {
  const subject = standInSubject(goal);
  const skipsBasics =
    KNOWS_BASICS.test(answers[0] ?? "") && !/beginner|nothing/i.test(answers[0] ?? "");
  const thorough = THOROUGH.test(answers[1] ?? "");
  const units: readonly { title: string; topics: readonly string[] }[] = [
    {
      title: `Getting started with ${subject}`,
      topics: [`What ${subject} is`, `The vocabulary of ${subject}`],
    },
    {
      title: `Core ideas of ${subject}`,
      topics: [`The building blocks of ${subject}`, `How the parts of ${subject} fit`],
    },
    {
      title: `Working with ${subject}`,
      topics: [`A worked example in ${subject}`, `Common mistakes in ${subject}`],
    },
  ];
  const kept = skipsBasics ? units.slice(1) : units;
  return {
    units: kept.map((unit) => ({
      title: unit.title,
      topics: unit.topics.flatMap((name) =>
        (thorough ? [`${name}: the idea`, `${name}: in practice`] : [name]).map((topic) => ({
          name: topic,
          anchor: null,
        })),
      ),
    })),
  };
}
