export type ScriptFormat = "course" | "short-video";

export const LOCKED = {
  harnessVersion: "lea-instruction-1",
  topicBand: { aim: 70, cap: 100 },
  clipBand: { aim: 64, cap: 72 },
  topicSentenceMaxWords: 25,
  introSentenceMaxWords: 20,
  maxNovelElements: 3,
} as const;

export function topicBudget(shortClips = false) {
  return shortClips ? LOCKED.clipBand : LOCKED.topicBand;
}
