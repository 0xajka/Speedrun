export interface StageTime {
  readonly stage: string;
  readonly startMinutes: number;
  readonly perTopic: { readonly low: number; readonly high: number };
}

export interface StageSample {
  readonly stage: string;
  readonly goalKind: string | null;
  readonly minutes: number;
  readonly topics: number;
}

export interface MinuteRange {
  readonly low: number;
  readonly high: number;
}

export interface BuildEstimate {
  readonly lowMinutes: number;
  readonly highMinutes: number;
  readonly byStage: Readonly<Record<string, MinuteRange>>;
}

export interface SizeEstimate {
  readonly topics: MinuteRange;
  readonly lessonMinutes: MinuteRange;
  readonly minutesToTree: MinuteRange;
  readonly build: BuildEstimate;
}

export const FALLBACK_TREE_STAGES: readonly StageTime[] = [
  { stage: "research.library", startMinutes: 22, perTopic: { low: 0, high: 0 } },
  { stage: "atoms.extract", startMinutes: 4, perTopic: { low: 0.65, high: 0.65 } },
  { stage: "organize.course", startMinutes: 1, perTopic: { low: 0.05, high: 0.05 } },
];

const TOPIC_SPREAD = 0.25;
const SECONDS_PER_TOPIC = 30;
const RECAP_SECONDS = 30;
const TOPICS_PER_LESSON = 4;
const LOW_QUANTILE = 0.25;
const HIGH_QUANTILE = 0.75;

function quantile(sorted: readonly number[], at: number): number {
  const position = (sorted.length - 1) * at;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  const low = sorted[below] ?? 0;
  const high = sorted[above] ?? low;
  return low + (high - low) * (position - below);
}

function measured(stage: StageTime, samples: readonly StageSample[]): StageTime {
  const totals = samples.map((sample) => sample.minutes).sort((a, b) => a - b);
  const startMinutes = Math.min(stage.startMinutes, quantile(totals, LOW_QUANTILE));
  const perTopic = samples
    .map((sample) => Math.max(0, sample.minutes - startMinutes) / Math.max(sample.topics, 1))
    .sort((a, b) => a - b);
  return {
    stage: stage.stage,
    startMinutes,
    perTopic: { low: quantile(perTopic, LOW_QUANTILE), high: quantile(perTopic, HIGH_QUANTILE) },
  };
}

export function stageTimesFrom(
  samples: readonly StageSample[],
  goalKind: string | null,
  stages: readonly string[] = FALLBACK_TREE_STAGES.map((time) => time.stage),
  fallback: readonly StageTime[] = FALLBACK_TREE_STAGES,
): StageTime[] {
  return stages.flatMap((name) => {
    const known = fallback.find((time) => time.stage === name) ?? {
      stage: name,
      startMinutes: 0,
      perTopic: { low: 0, high: 0 },
    };
    const forStage = samples.filter((sample) => sample.stage === name);
    const sameKind = forStage.filter((sample) => sample.goalKind === goalKind);
    const chosen = sameKind.length > 0 ? sameKind : forStage;
    if (chosen.length > 0) return [measured(known, chosen)];
    return fallback.some((time) => time.stage === name) ? [known] : [];
  });
}

export function topicRange(outlineTopics: number): MinuteRange {
  const topics = Math.max(outlineTopics, 1);
  return {
    low: Math.max(1, Math.floor(topics * (1 - TOPIC_SPREAD))),
    high: Math.ceil(topics * (1 + TOPIC_SPREAD)),
  };
}

export function buildEstimate(topics: MinuteRange, stages: readonly StageTime[]): BuildEstimate {
  const byStage = Object.fromEntries(
    stages.map((time) => [
      time.stage,
      {
        low: Math.round(time.startMinutes + time.perTopic.low * topics.low),
        high: Math.round(time.startMinutes + time.perTopic.high * topics.high),
      },
    ]),
  );
  const ranges = Object.values(byStage);
  return {
    lowMinutes: ranges.reduce((sum, range) => sum + range.low, 0),
    highMinutes: ranges.reduce((sum, range) => sum + range.high, 0),
    byStage,
  };
}

export function estimateSize(
  outlineTopics: number,
  stages: readonly StageTime[] = FALLBACK_TREE_STAGES,
): SizeEstimate {
  const topics = topicRange(outlineTopics);
  const lessonMinutes = (count: number) =>
    Math.ceil(
      (count * SECONDS_PER_TOPIC + Math.ceil(count / TOPICS_PER_LESSON) * RECAP_SECONDS) / 60,
    );
  const build = buildEstimate(topics, stages);
  return {
    topics,
    lessonMinutes: { low: lessonMinutes(topics.low), high: lessonMinutes(topics.high) },
    minutesToTree: { low: build.lowMinutes, high: build.highMinutes },
    build,
  };
}
