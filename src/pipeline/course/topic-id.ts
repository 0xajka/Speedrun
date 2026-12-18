export const TOPIC_ID_SEPARATOR = "::";
const TOPIC_SLUG = /^[a-z0-9-]+$/;

export function slugOf(topicId: string): string {
  return topicId.split(TOPIC_ID_SEPARATOR).pop() ?? "";
}

export function lessonIdOf(conceptId: string): string {
  return conceptId.split(TOPIC_ID_SEPARATOR, 1)[0] ?? "";
}

export function topicIdProblems(topicId: string, lessonId: string): string[] {
  const problems: string[] = [];
  if (!topicId.startsWith(`${lessonId}${TOPIC_ID_SEPARATOR}`)) {
    problems.push(
      `topic id ${JSON.stringify(topicId)} must start with "${lessonId}${TOPIC_ID_SEPARATOR}" (the LESSON is derived from the id)`,
    );
  }
  const slug = slugOf(topicId);
  if (!TOPIC_SLUG.test(slug)) {
    problems.push(
      `${topicId}: last id segment "${slug}" must match [a-z0-9-]+ (it is the family-map slug)`,
    );
  }
  return problems;
}

export function lessonIdProblems(lessonId: string): string[] {
  return !lessonId || lessonId.includes(TOPIC_ID_SEPARATOR)
    ? [`LESSON id ${JSON.stringify(lessonId)} is empty or contains "${TOPIC_ID_SEPARATOR}"`]
    : [];
}
