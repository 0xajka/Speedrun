import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import type { MotionPlan } from "../../../src/pipeline/video/motion/storyboard.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { bindReferences, type verifyReferences } from "./references.ts";
import type { ApprovedScripts as Scripts } from "./scripts.ts";

type Exchange = Scripts["exchanges"][number];
export type Verified = ReturnType<typeof verifyReferences>;

function practice(n: Narration, exchange: Exchange | undefined, start: number) {
  const { cell, words, practice } = n;
  if (!practice && !exchange?.exchange) return null;
  if (!practice || !exchange?.exchange || exchange.id !== cell.id)
    throw new Error(`lesson index: missing exchange for ${cell.id}`);
  const opening = words[practice.cue - 1];
  const last = words[practice.reveal - 2];
  const answer = words[practice.reveal - 1];
  if (!opening || !last || !answer)
    throw new Error(`lesson index: missing answer timing for ${cell.id}`);
  return {
    ...exchange.exchange,
    kind: exchange.check.kind,
    sourceIds: [
      ...new Set([...exchange.check.answer.sourceIds, ...exchange.check.feedback.sourceIds]),
    ],
    questionAt: start + opening.s,
    questionEnds: start + last.e,
    answerAt: start + answer.s,
    pause: answer.s - last.e,
  };
}

function shotText(plan: MotionPlan) {
  const parts = new Map(plan.board.parts.map((p) => [p.id, p]));
  return plan.narrations.flatMap((n) => {
    const part = parts.get(n.cell.id);
    if (!part) throw new Error(`lesson index: missing shots for ${n.cell.id}`);
    return part.shots.map((shot, i) => {
      const end = part.shots[i + 1]?.word ?? n.words.length + 1;
      return {
        firstWord: shot.word,
        lastWord: end - 1,
        transcript: n.words
          .slice(shot.word - 1, end - 1)
          .map((w) => w.w)
          .join(" "),
      };
    });
  });
}

export function lessonIndex(plan: MotionPlan, scripts: Scripts, verified: Verified | null) {
  const { timeline, narrations, report } = plan;
  const facts = bindReferences(
    narrations.flatMap((n) => n.facts),
    verified,
  );
  const corrections = verified?.filter((r) => r.role === "misconception");
  const text = shotText(plan);
  const calculations = new Map(report.calculations.map((c) => [c.shot, c]));
  const shots = timeline.clips.map(
    ({ start, end, reveal, cell, scene, sources, speechEnd, topic, routeStops }, i) => ({
      number: i + 1,
      cell,
      topic,
      speechEnd,
      firstFrame: Math.ceil(start * report.fps),
      lastFrame: Math.min(report.frames, Math.ceil(end * report.fps)) - 1,
      start,
      end,
      reveal,
      ...text[i],
      calculation: calculations.get(i + 1),
      sources,
      scene,
      ...(routeStops && { routeStops }),
    }),
  );
  const parts = narrations.map((n, i) => {
    const start = timeline.narrationStarts[i];
    if (start === undefined) throw new Error("lesson index: missing speech start");
    return {
      id: n.cell.id,
      title: n.cell.term,
      kind: n.cell.kind,
      scriptSha256: sha256(n.script),
      fingerprint: n.fingerprint,
      start,
      end: start + n.duration,
      practice: practice(n, scripts.exchanges[i], start),
    };
  });
  return {
    format: "lesson-index-v1",
    source: verified ? "researched" : "supplied-course",
    fps: report.fps,
    seconds: report.seconds,
    frames: report.frames,
    facts,
    ...(corrections?.length && { corrections }),
    parts,
    shots,
  };
}
