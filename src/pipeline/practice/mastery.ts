export type Mastery = "new" | "learning" | "known";

export interface Attempt {
  readonly at: Date;
  readonly form: string;
  readonly correct: boolean;
}

const TWELVE_HOURS = 12 * 3_600_000;

const dayOf = (instant: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);

function countsAsTwoSessions(first: Attempt, second: Attempt, timeZone: string): boolean {
  return (
    first.form !== second.form &&
    Math.abs(second.at.getTime() - first.at.getTime()) >= TWELVE_HOURS &&
    dayOf(first.at, timeZone) !== dayOf(second.at, timeZone)
  );
}

export function masteryOf(
  attempts: readonly Attempt[],
  timeZone: string,
  resetAt: Date | null = null,
): Mastery {
  const counted = resetAt === null ? attempts : attempts.filter((a) => a.at > resetAt);
  const ordered = [...counted].sort((a, b) => a.at.getTime() - b.at.getTime());
  const lastMiss = ordered.findLastIndex((attempt) => !attempt.correct);
  const since = ordered.slice(lastMiss + 1);
  if (since.length === 0) return ordered.length === 0 ? "new" : "learning";
  const known = since.some((first, index) =>
    since.slice(index + 1).some((second) => countsAsTwoSessions(first, second, timeZone)),
  );
  return known ? "known" : "learning";
}

interface GradeLine {
  readonly atomId: string;
  readonly met: boolean;
  readonly mark?: "present" | "missing" | "wrong";
  readonly feedback?: string;
}

export interface Grade {
  readonly shown: "mark" | "model";
  readonly lines: readonly GradeLine[];
  readonly message: string | null;
}

export function gradeWritten(input: {
  readonly graderUp: boolean;
  readonly atoms: readonly string[];
  readonly met: readonly string[];
  readonly modelAnswer: string;
}): Grade {
  if (!input.graderUp) {
    return { shown: "model", lines: [], message: input.modelAnswer };
  }
  return {
    shown: "mark",
    lines: input.atoms.map((atomId) => ({ atomId, met: input.met.includes(atomId) })),
    message: null,
  };
}

export interface DueItem {
  readonly id: string;
  readonly courseTitle: string;
  readonly prompt: string;
}

export function takeSet(
  due: readonly DueItem[],
  limit = 20,
): { set: DueItem[]; keepGoing: boolean } {
  return { set: due.slice(0, limit), keepGoing: due.length > limit };
}

export function mixCourses(
  groups: readonly { readonly title: string; readonly items: readonly DueItem[] }[],
  order: readonly string[],
): DueItem[] {
  const byTitle = new Map(groups.map((group) => [group.title, group.items]));
  return order.flatMap((title) => [...(byTitle.get(title) ?? [])]);
}
