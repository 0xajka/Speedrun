import { introMisconceptionOf, topicOf } from "../course/cells.ts";
import { courseExampleTokens } from "../course/example-tokens.ts";
import { bannedLabelsOf, reservedSiblingCases } from "../course/family-map.ts";
import { alternateNamesOf } from "../course/intro-names.ts";
import { lookupForms } from "../course/term-variants.ts";
import { tierOf } from "../course/tiers.ts";
import { slugOf } from "../course/topic-id.ts";
import { readingProfile } from "../reading/profile.ts";
import { bannedExampleGate } from "./banned-example.ts";
import { checkParagraphBreaks } from "./beat-spacing.ts";
import { readabilityExemptTerms } from "./cell-spec.ts";
import { type CellView, cellView, introRowOf } from "./cell-view.ts";
import { checkExampleReasoning } from "./circular-example.ts";
import { checkClosingContext } from "./closing-context.ts";
import { allConceptTerms, genusExemptReason, taughtRows } from "./course-facts.ts";
import { checkAliasPair } from "./dual-name.ts";
import { checkCaseBudget } from "./example-count.ts";
import { assignedCases, counterexampleNames } from "./example-lanes.ts";
import {
  checkUpcomingAliases,
  checkUpcomingTopics,
  futureConceptHitTerms,
  futureVariantHitTerms,
} from "./future-concepts.ts";
import { genusGate } from "./genus.ts";
import { checkOverview } from "./intro-gate-set.ts";
import { checkOverviewCorrection } from "./intro-misconception-paragraph.ts";
import { checkDenseTerms } from "./jargon.ts";
import { lengthGate, markerGate } from "./length-marker.ts";
import { checkReadability } from "./reading-level.ts";
import { spokenFormGate, spokenOf } from "./spoken-form.ts";
import { countWords } from "./text.ts";
import type { GateContext, GateResult } from "./types.ts";
import { checkSpokenSymbols } from "./voiced-punctuation.ts";

function topicOwnGates(ctx: GateContext, view: CellView): GateResult[] {
  const { course, cell, draft } = ctx;
  const topic = topicOf(course, cell.id);
  const row = view.lessonRows.find((r) => r.conceptId === cell.id);
  const parentTerm = row ? tierOf(row, view.lessonRows).parentTerm : null;
  const alternates = alternateNamesOf(course, topic.id);
  const dual = checkAliasPair(draft.script, alternates);
  const { circular, echo } = checkExampleReasoning(draft.script, topic.term, view.spec.childTerms);
  const genus = genusGate(draft.script, {
    term: parentTerm,
    alternates: topic.parentId ? alternateNamesOf(course, topic.parentId) : [],
    exempt: topic.parentId ? genusExemptReason(course, topic.parentId) !== undefined : false,
  });
  return [
    ...(dual ? [dual] : []),
    circular,
    echo,
    ...(genus ? [genus] : []),
    checkParagraphBreaks(draft.script),
    checkClosingContext(draft.script, {
      term: topic.term,
      alternates,
      otherTerms: allConceptTerms(course),
    }),
  ];
}

function introOwnGates(ctx: GateContext, view: CellView): GateResult[] {
  const { course, draft } = ctx;
  const requiresCorrection = introMisconceptionOf(course, view.lessonId) !== null;
  const misconception = checkOverviewCorrection(draft.script, requiresCorrection, [
    ...new Set(view.lessonRows.flatMap((row) => lookupForms(row.term))),
  ]);
  return [
    ...(misconception ? [misconception] : []),
    ...checkOverview({
      script: draft.script,
      declaredCases: draft.examples,
      lessonOwnTerm: view.spec.term,
      lessonRows: view.lessonRows.map((row) => introRowOf(course, row)),
      otherLessonRows: taughtRows(course)
        .filter((r) => r.lessonId !== view.lessonId)
        .map((r) => introRowOf(course, r)),
      requiresCorrection,
      caseKeywords: courseExampleTokens(course),
    }),
  ];
}

function exampleCount(ctx: GateContext, view: CellView): GateResult {
  const { course, cell, draft } = ctx;
  const row = view.lessonRows.find((r) => r.conceptId === cell.id);
  return checkCaseBudget({
    declaredCases: draft.examples,
    licensedContrastLabels: [
      ...counterexampleNames(course, cell.id),
      ...reservedSiblingCases(course, view.lessonId, slugOf(cell.id)),
    ],
    hasPositiveLane: assignedCases(course, cell.id).length > 0,
    tier: row ? tierOf(row, view.lessonRows).tier : "leaf",
  });
}

export function runDeterministicGates(ctx: GateContext): GateResult[] {
  const { course, cell, draft } = ctx;
  const view = cellView(ctx);
  const isTopic = cell.kind === "topic";
  const spoken = spokenOf(ctx);
  const profile = readingProfile(course.file.audience);
  const gates = [
    bannedExampleGate(draft.script, bannedLabelsOf(course, view.lessonId)),
    ...(isTopic ? topicOwnGates(ctx, view) : introOwnGates(ctx, view)),
    checkDenseTerms(draft.script),
    spokenFormGate(spoken),
    checkSpokenSymbols(spoken.spoken),
    checkReadability({
      script: spoken.spoken,
      isIntro: !isTopic,
      fkMax: isTopic ? profile.topicFkMax : profile.introFkMax,
      ignoredLabels: readabilityExemptTerms(view.spec),
      lexicon: view.lexicon,
    }),
    checkUpcomingTopics(draft.script, view.future, view.allowedAlternatives),
    checkUpcomingAliases(draft.script, view.future, view.allowedAlternatives),
    lengthGate(countWords(spoken.spoken), view.cap),
    markerGate(draft.validCaseList),
  ];
  return isTopic && draft.validCaseList ? [...gates, exampleCount(ctx, view)] : gates;
}

export function futureScanHits(ctx: GateContext): string[] {
  const view = cellView(ctx);
  return futureConceptHitTerms(
    checkUpcomingTopics(ctx.draft.script, view.future, view.allowedAlternatives),
  );
}

export function futureVariantHits(ctx: GateContext): string[] {
  const view = cellView(ctx);
  return futureVariantHitTerms(
    checkUpcomingAliases(ctx.draft.script, view.future, view.allowedAlternatives),
  );
}

export function wordCap(ctx: GateContext): number {
  return cellView(ctx).cap;
}
