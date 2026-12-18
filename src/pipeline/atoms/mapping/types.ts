import type { CostEvent } from "../../cost/cost-event.ts";
import type { CoverageResult } from "../coverage.ts";
import type { CheckedAtom, TopicAtoms } from "../extract.ts";
import type { Kit } from "../kit.ts";
import type { AtomBrief, Library, SealedItem } from "../library.ts";
import type { TopicDraft, TopicMap } from "../topics.ts";

export interface AtomMapInput {
  readonly brief: AtomBrief;
  readonly library: Library;
  readonly sealed: readonly SealedItem[];
}

interface MappedAtom extends CheckedAtom {
  readonly id: string;
}

interface MappedTopic {
  readonly id: string;
  readonly draft: TopicDraft;
  readonly made: TopicAtoms;
  readonly atoms: readonly MappedAtom[];
  readonly kit: Kit | null;
}

export interface AtomMapRun {
  readonly library: Library;
  readonly topicMap: TopicMap;
  readonly topics: readonly MappedTopic[];
  readonly coverage: CoverageResult;
  readonly costs: readonly CostEvent[];
}
