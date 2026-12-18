import type { ScriptCell } from "../../run/scripts/script-cell.ts";
import { bindNarration, type Storyboard } from "./timeline.ts";
export const cell: ScriptCell = {
  n: 1,
  id: "first",
  stem: "001-first",
  kind: "topic",
  term: "Recall",
  unit: 1,
  unitTitle: "Screening",
  lesson: "lesson",
  lessonTitle: "Counters",
  lessonStatement: "First count the hits",
  rounds: 1,
  madeBy: null,
  checkedBy: null,
  words: 7,
  escalation: null,
  converged: true,
  judges: 1,
  gates: 1,
  failed: [],
  definition: null,
};
export const terms = "Count the hits. Which set? All positives.";
export const facts = [{ id: "first#1", statement: "Recall counts hits among all positives." }];
export const times = terms.split(" ").map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
export function take(id = "first", pace = 1) {
  const words = times.map((w) => ({ w: w.w, s: w.s * pace, e: w.e * pace }));
  return bindNarration({ ...cell, id, stem: `001-${id}` }, terms, facts, {
    words,
    duration: 3.5 * pace,
  });
}
export const concept = {
  kind: "concept",
  subject: { icon: "target", label: "Recall" },
  detail: "Count the hits.",
} as const;
const quiz = { kind: "retrieval", question: "Which set?", answer: "All positives." } as const;
export function board(ids = ["first"]): Storyboard {
  return {
    format: "motion-storyboard-v1",
    parts: ids.map((id) => ({
      id,
      fingerprint: take(id).fingerprint,
      shots: [
        { word: 1, scene: { ...concept, subject: { ...concept.subject } }, atoms: [1] },
        { word: 4, scene: { ...quiz }, reveal: 6, atoms: [1] },
      ],
    })),
  };
}
