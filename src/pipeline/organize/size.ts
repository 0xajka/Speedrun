import type { OrganizedUnit, PlacedTopic } from "./types.ts";

const MIN_TOPICS = 3;
const MAX_TOPICS = 5;
const TOPIC_SECONDS = 30;
const RECAP_SECONDS = 30;
const LESSON_SECONDS = 180;
const FORMULA_SECONDS = 3;

export function boardSecondsOfTopic(topic: PlacedTopic): number {
  return topic.atoms.reduce(
    (sum, atom) => sum + (atom.boardSeconds ?? (atom.notation ? FORMULA_SECONDS : 0)),
    0,
  );
}

const topicSeconds = (topic: PlacedTopic) => TOPIC_SECONDS + boardSecondsOfTopic(topic);

export const lessonSeconds = (topics: readonly PlacedTopic[]) =>
  topics.reduce((sum, topic) => sum + topicSeconds(topic), RECAP_SECONDS);

export const fitsInLesson = (topics: readonly PlacedTopic[]) =>
  topics.length <= MAX_TOPICS && lessonSeconds(topics) <= LESSON_SECONDS;

export function shortLessons(units: readonly OrganizedUnit[], topics: readonly PlacedTopic[]) {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const placed = (ids: readonly string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  let number = 0;
  return units.flatMap((unit) =>
    unit.lessons.flatMap((lesson, index) => {
      number += 1;
      const mine = placed(lesson.topics);
      if (mine.length >= MIN_TOPICS) return [];
      const neighbours = [unit.lessons[index - 1], unit.lessons[index + 1]].flatMap((next) =>
        next === undefined ? [] : [placed(next.topics)],
      );
      const joinable = neighbours.some((next) => fitsInLesson([...mine, ...next]));
      return joinable
        ? [
            {
              lesson: number,
              kind: "size" as const,
              detail: `the lesson holds ${mine.length} topics and a neighbour in the same unit has room, so it should hold three to five`,
            },
          ]
        : [];
    }),
  );
}
