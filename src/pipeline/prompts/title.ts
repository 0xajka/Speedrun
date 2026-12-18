const NUMBERED_TITLE = /^(\d+(?:\.\d+)*)\s+(.*)$/;

export interface TitleParts {
  readonly topicId: string;
  readonly topicName: string;
}

export function splitTitle(title: string): TitleParts {
  const trimmed = title.trim();
  const match = trimmed.match(NUMBERED_TITLE);
  return match
    ? { topicId: match[1] ?? "", topicName: match[2] ?? "" }
    : { topicId: "", topicName: trimmed };
}

export function topicLine(title: string): string {
  const { topicId, topicName } = splitTitle(title);
  return `${topicId} ${topicName}`.trim();
}
