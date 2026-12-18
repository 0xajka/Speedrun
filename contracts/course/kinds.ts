export const GOAL_KINDS = ["exam", "skill", "interest", "own_material"] as const;

export const TOPIC_TYPES = [
  "concept",
  "event",
  "process",
  "procedure",
  "principle",
  "person_or_work",
] as const;

export const IMAGE_KINDS = ["real", "drawn", "generated"] as const;

export const IMAGE_MAKERS = ["anthropic", "openai", "mistral", "owner", "commons", "code"] as const;

export const ATOM_KINDS = [
  "definition",
  "fact",
  "relation",
  "step",
  "example",
  "misconception",
  "limit",
] as const;

export const WRITERS = ["anthropic", "openai", "mistral", "owner"] as const;

export const CHECKERS = ["anthropic", "openai", "mistral", "stand-in"] as const;
