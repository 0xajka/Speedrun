import { TAUGHT_STATUSES } from "../atoms/coverage.ts";
import type { CheckedAtom } from "../atoms/extract.ts";
import type { Library } from "../atoms/library.ts";
import type { TopicDraft } from "../atoms/topics.ts";
import type { CourseFile, CourseTopic } from "../course/types.ts";
import { boardSecondsOf } from "./board-time.ts";
import type { OrganizedCourse, OrganizeTopic, PlacedTopic } from "./types.ts";

interface MappedTopic {
  readonly id: string;
  readonly draft: TopicDraft;
  readonly made: { readonly heldOut: string | null };
  readonly atoms: readonly (CheckedAtom & { readonly id: string })[];
}

export function organizeTopicsOf(
  topics: readonly MappedTopic[],
  library: Library,
  superseded: readonly { readonly id: string }[] = [],
): OrganizeTopic[] {
  const replaced = new Set(superseded.map((item) => item.id));
  const rank = new Map(library.passages.map((passage, index) => [passage.id, index]));
  return topics.flatMap((topic) => {
    const taught = topic.atoms.filter(
      (atom) => TAUGHT_STATUSES.has(atom.status) && !replaced.has(atom.id),
    );
    if (topic.made.heldOut !== null || taught.length === 0) return [];
    const ranks = topic.draft.evidence.map((id) => rank.get(id) ?? Number.MAX_SAFE_INTEGER);
    return [
      {
        id: topic.id,
        name: topic.draft.name,
        learnerCan: topic.draft.learnerCan,
        type: topic.draft.type,
        otherNames: topic.draft.otherNames,
        sourceRank: Math.min(Number.MAX_SAFE_INTEGER, ...ranks),
        atoms: taught.map((atom) => ({
          id: atom.id,
          statement: atom.statement,
          kind: atom.kind,
          notation: atom.notation !== null && atom.notation !== undefined,
          boardSeconds: boardSecondsOf(atom.notation),
        })),
      },
    ];
  });
}

function courseTopic(lessonId: string, topic: PlacedTopic): CourseTopic {
  const of = (kind: string) => topic.atoms.find((atom) => atom.kind === kind)?.statement;
  const misconception = of("misconception");
  return {
    id: `${lessonId}::${topic.id}`,
    term: topic.name,
    learnerCan: topic.learnerCan,
    grain: "standalone",
    parentId: null,
    definition: of("definition") ?? topic.learnerCan,
    atoms: topic.atoms.map((atom) => atom.statement),
    example: null,
    closing: misconception
      ? { mode: "misrule", mistakenBelief: misconception }
      : { mode: "bound", scopeLimit: of("limit") ?? "Stay within the supplied facts." },
    type: topic.type,
    ...(topic.otherNames.length > 0 && { alternateNames: [...topic.otherNames] }),
  };
}

export function courseFileOf(name: string, code: string, course: OrganizedCourse): CourseFile {
  const byId = new Map(course.topics.map((topic) => [topic.id, topic]));
  let lessonCount = 0;
  return {
    courseName: name,
    courseCode: code,
    units: course.units.map((unit, u) => ({
      unit: u + 1,
      title: unit.title,
      lessons: unit.lessons.map((lesson) => {
        lessonCount += 1;
        const id = `${code}-${lessonCount}`;
        return {
          id,
          title: lesson.title,
          bigIdea: lesson.bigIdea,
          statement: lesson.bigIdea,
          atoms: [],
          introMisconception: null,
          topics: lesson.topics.flatMap((topicId) => {
            const topic = byId.get(topicId);
            return topic ? [courseTopic(id, topic)] : [];
          }),
        };
      }),
    })),
  };
}
