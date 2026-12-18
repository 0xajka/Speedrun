import type { TierRow } from "./tiers.ts";
export type ClosingTask =
  | { mode: "contrast"; compareWith: string; decidingProperty: string }
  | { mode: "misrule"; mistakenBelief: string }
  | { mode: "bound"; scopeLimit: string };

export interface CourseExample {
  label: string;
  why: string;
}

export interface KitBeat {
  beat: string;
  statements: string[];
}

export interface KitSayAs {
  text: string;
  say: string;
  form: "ipa" | "soundsLike" | "spell" | "word";
  source: "passage" | "model" | "owner" | "report";
  caseSensitive: boolean;
}

export interface KitExhibit {
  id: string;
  kind: "formula" | "worked" | "code" | "table";
  notation: string;
  language: string | null;
  steps: string[];
  alt: string;
}

export interface TeachingKit {
  beats: KitBeat[];
  otherNames: string[];
  sayAs: KitSayAs[];
  exhibits: KitExhibit[];
  imageKind: "real" | "drawn" | "generated" | "none";
}

export interface CourseTopic {
  id: string;
  term: string;
  learnerCan?: string;
  grain: "class" | "standalone";
  parentId: string | null;
  definition: string;
  atoms: string[];
  example: CourseExample | null;
  closing: ClosingTask;
  alternateNames?: string[];
  type?: string;
  genusExempt?: string;
  kit?: TeachingKit;
  ownerAsks?: string[];
}

export interface CourseLesson {
  curriculumExcerpt?: string;
  id: string;
  title: string;
  bigIdea?: string;
  statement: string;
  atoms: string[];
  introMisconception: string | null;
  topics: CourseTopic[];
  bannedLabels?: string[];
  review?: true;
}

export interface CourseUnit {
  unit: number;
  title: string;
  lessons: CourseLesson[];
}

export interface CourseVoicePins {
  modelId: string;
  pronunciationDictId: string | null;
  lexiconHash?: string | null;
}

export interface CourseFile {
  courseName: string;
  courseCode: string;
  subject?: string;
  audience?: string;
  depth?: string;
  voice?: CourseVoicePins;
  units: CourseUnit[];
}

export interface OrderRow extends TierRow {
  position: number;
  unit: number;
  lessonId: string;
}

export interface Course {
  shortClips?: boolean;
  file: CourseFile;
  path: string;
  order: OrderRow[];
  topicById: ReadonlyMap<string, CourseTopic>;
  lessonById: ReadonlyMap<string, CourseLesson>;
  lessonOfTopic: ReadonlyMap<string, CourseLesson>;
  unitOfLesson: ReadonlyMap<string, number>;
  rowsByLesson: ReadonlyMap<string, OrderRow[]>;
  glossary: string[];
  warnings: string[];
}

export type CellKind = "topic" | "lesson";

export interface Cell {
  kind: CellKind;
  id: string;
}
