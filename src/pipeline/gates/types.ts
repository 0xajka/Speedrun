import type { Allocation } from "../course/family-map.ts";
import type { Cell, Course } from "../course/types.ts";

export interface GateResult {
  readonly gate: string;
  readonly detail: string;
  readonly evidence: string[];
  readonly pass: boolean;
}

export interface Draft {
  script: string;
  wordCount: number;
  examples: string[];
  validCaseList: boolean;
}

export interface GateContext {
  allocation?: Allocation | undefined;
  course: Course;
  cell: Cell;
  draft: Draft;
}
