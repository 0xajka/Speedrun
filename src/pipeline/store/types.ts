export const STORE_COURSE_KINDS = ["own", "release"] as const;
export type StoreCourseKind = (typeof STORE_COURSE_KINDS)[number];

export const STORE_COURSE_STAGES = [
  "scoping",
  "outline_ready",
  "researching",
  "tree_review",
  "generating",
  "ready",
] as const;
export type StoreCourseStage = (typeof STORE_COURSE_STAGES)[number];

export const STORE_GOAL_KINDS = ["exam", "skill", "interest", "own_material"] as const;
export type StoreGoalKind = (typeof STORE_GOAL_KINDS)[number];

export const STORE_TOPIC_TYPES = [
  "concept",
  "event",
  "process",
  "procedure",
  "principle",
  "person_or_work",
] as const;
export type StoreTopicType = (typeof STORE_TOPIC_TYPES)[number];

export const STORE_TOPIC_STATUSES = ["ok", "thin", "held_out"] as const;
export type StoreTopicStatus = (typeof STORE_TOPIC_STATUSES)[number];

export const STORE_FILE_BUCKETS = ["private", "public"] as const;
export type StoreFileBucket = (typeof STORE_FILE_BUCKETS)[number];

export const STORE_FILE_KINDS = [
  "upload",
  "page_copy",
  "audio",
  "image",
  "cover",
  "avatar",
  "export",
] as const;
export type StoreFileKind = (typeof STORE_FILE_KINDS)[number];

export const STORE_FILE_STATUSES = ["pending", "ready", "rejected"] as const;
export type StoreFileStatus = (typeof STORE_FILE_STATUSES)[number];

export const STORE_SOURCE_ORIGINS = ["web", "upload"] as const;
export type StoreSourceOrigin = (typeof STORE_SOURCE_ORIGINS)[number];

export const STORE_SOURCE_EXTRACTIONS = ["html", "text_layer", "ocr"] as const;
export type StoreSourceExtraction = (typeof STORE_SOURCE_EXTRACTIONS)[number];

export const STORE_ATOM_KINDS = [
  "definition",
  "fact",
  "relation",
  "step",
  "example",
  "misconception",
  "limit",
] as const;
export type StoreAtomKind = (typeof STORE_ATOM_KINDS)[number];

export const STORE_ATOM_STATUSES = ["kept", "fixed", "dropped", "disputed", "superseded"] as const;
export type StoreAtomStatus = (typeof STORE_ATOM_STATUSES)[number];

export const STORE_ATOM_ORIGINS = ["pipeline", "owner"] as const;
export type StoreAtomOrigin = (typeof STORE_ATOM_ORIGINS)[number];

export const STORE_ATOM_VERIFICATIONS = ["sourced", "owner_stated", "contradicted"] as const;
export type StoreAtomVerification = (typeof STORE_ATOM_VERIFICATIONS)[number];

export const STORE_IMAGE_KINDS = ["real", "drawn", "generated"] as const;
export type StoreImageKind = (typeof STORE_IMAGE_KINDS)[number];

export const STORE_QUESTION_FORMS = [
  "recall",
  "tell_apart",
  "application",
  "order",
  "predict",
  "find_the_bug",
] as const;
export type StoreQuestionForm = (typeof STORE_QUESTION_FORMS)[number];

export const STORE_PIECE_STATUSES = [
  "fresh",
  "drifted",
  "stale",
  "rebuilding",
  "held_out",
] as const;
export type StorePieceStatus = (typeof STORE_PIECE_STATUSES)[number];

export const STORE_PIECE_ORIGINS = ["pipeline", "owner", "ai_edit", "connector"] as const;
export type StorePieceOrigin = (typeof STORE_PIECE_ORIGINS)[number];

export const STORE_WRITERS = ["anthropic", "openai", "mistral", "owner"] as const;
export type StoreWriter = (typeof STORE_WRITERS)[number];

export const STORE_CHECKERS = ["anthropic", "openai", "mistral", "stand-in"] as const;
export type StoreChecker = (typeof STORE_CHECKERS)[number];

export const STORE_RUN_MODES = ["fast", "overnight"] as const;
export type StoreRunMode = (typeof STORE_RUN_MODES)[number];

export const STORE_RUN_KINDS = ["build", "rebuild", "extract"] as const;
export type StoreRunKind = (typeof STORE_RUN_KINDS)[number];

export const STORE_RUN_PARTS = ["tree", "lessons", "unit"] as const;
export type StoreRunPart = (typeof STORE_RUN_PARTS)[number];

export const STORE_RUN_STATUSES = [
  "queued",
  "running",
  "waiting_user",
  "succeeded",
  "failed",
  "cancelled",
] as const;
export type StoreRunStatus = (typeof STORE_RUN_STATUSES)[number];

export const STORE_RUN_ITEM_STATES = ["queued", "running", "done", "held_out", "skipped"] as const;
export type StoreRunItemState = (typeof STORE_RUN_ITEM_STATES)[number];

export const STORE_EMBEDDING_DIMENSIONS = 1536;

export type StoreErrorCode =
  | "invalid_input"
  | "not_found"
  | "forbidden"
  | "conflict"
  | "rule_violation";

interface StoreError {
  readonly code: StoreErrorCode;
  readonly message: string;
  readonly fields?: Readonly<Record<string, string>>;
  readonly currentVersion?: number;
  readonly currentRevision?: string;
}

export type StoreResult<T> =
  | { readonly ok: true; readonly data: T; readonly replayed?: true }
  | { readonly ok: false; readonly error: StoreError };

export type StoreScope =
  | { readonly kind: "user"; readonly ownerId: string }
  | { readonly kind: "job"; readonly name: string; readonly ownerId: string }
  | { readonly kind: "system"; readonly name: string; readonly ownerId: string }
  | { readonly kind: "public" };

type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface ScriptSentence {
  readonly text: string;
  readonly atomIds: readonly string[];
}

export interface AudioWordTime {
  readonly w: string;
  readonly s: number;
  readonly e: number;
  readonly ps?: number | undefined;
  readonly pe?: number | undefined;
}

export interface DeleteResult {
  readonly deleted: true;
  readonly id: string;
}

export function storeOk<T>(data: T, replayed?: true): StoreResult<T> {
  return replayed ? { ok: true, data, replayed } : { ok: true, data };
}

export function storeErr(
  code: StoreErrorCode,
  message: string,
  extra?: {
    readonly fields?: Readonly<Record<string, string>>;
    readonly currentVersion?: number;
    readonly currentRevision?: string;
  },
): StoreResult<never> {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(extra?.fields !== undefined ? { fields: extra.fields } : {}),
      ...(extra?.currentVersion !== undefined ? { currentVersion: extra.currentVersion } : {}),
      ...(extra?.currentRevision !== undefined ? { currentRevision: extra.currentRevision } : {}),
    },
  };
}
