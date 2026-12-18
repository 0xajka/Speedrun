import type { ATOM_KINDS, TOPIC_TYPES } from "../../../contracts/course/kinds.ts";
import type {
  CodeCheck,
  CodeFiles,
  CodeTaskLanguage,
  QuestionType,
} from "../../../contracts/course/question-forms.ts";
import type { StoreQuestionForm } from "../store/types.ts";

type AtomKind = (typeof ATOM_KINDS)[number];
type TopicType = (typeof TOPIC_TYPES)[number];

export interface QuestionAtom {
  readonly id: string;
  readonly kind: AtomKind;
  readonly statement: string;
  readonly status: string;
  readonly notation: {
    readonly format: "latex" | "code";
    readonly text: string;
    readonly language?: string | null;
  } | null;
  readonly embedding?: readonly number[] | null;
  readonly fromUpload?: boolean;
}

export interface QuestionTopic {
  readonly id: string;
  readonly name: string;
  readonly learnerCan: string | null;
  readonly type: TopicType;
  readonly atoms: readonly QuestionAtom[];
}

export interface Neighbour {
  readonly topicName: string;
  readonly atom: QuestionAtom;
}

export type { QuestionType };

export interface WrongSource {
  readonly ref: string;
  readonly atom: QuestionAtom;
  readonly from: "misconception" | "neighbour";
  readonly topicName: string | null;
}

export interface PlanItem {
  readonly id: string;
  readonly type: QuestionType;
  readonly form: StoreQuestionForm | null;
  readonly atomIds: readonly string[];
  readonly sources: readonly WrongSource[];
  readonly contrast: Neighbour | null;
  readonly disputed: boolean;
}

export interface TopicPlan {
  readonly items: readonly PlanItem[];
  readonly singleForm: readonly string[];
}

export const formLabel = (item: Pick<PlanItem, "type" | "form">): string => item.form ?? item.type;

export interface ChoiceOption {
  readonly id: string;
  readonly text: string;
  readonly whyWrong: string | null;
  readonly sourceAtomId: string | null;
}

interface NumberVariant {
  readonly givens: Readonly<Record<string, number>>;
  readonly key: number;
}

interface NumberKey {
  readonly formula: string;
  readonly unit: string;
  readonly tolerance: number;
  readonly variants: readonly NumberVariant[];
  readonly template: string;
}

interface RubricLine {
  readonly atomId: string;
  readonly statement: string;
}

interface Drafted {
  readonly plan: PlanItem;
  readonly stem: string;
  readonly explanation: string;
}

export interface ChoiceDraft extends Drafted {
  readonly type: "choice";
  readonly options: readonly ChoiceOption[];
  readonly key: string;
}

export interface WrittenDraft extends Drafted {
  readonly type: "written";
  readonly rubric: readonly RubricLine[];
  readonly modelAnswer: string;
}

export interface NumberDraft extends Drafted {
  readonly type: "number";
  readonly numberKey: NumberKey;
}

export interface CodeTaskKey {
  readonly language: CodeTaskLanguage;
  readonly starter: CodeFiles;
  readonly solution: CodeFiles;
  readonly checks: readonly CodeCheck[];
  readonly timeLimitMs: number;
}

export interface CodeTaskDraft extends Drafted {
  readonly type: "code";
  readonly codeKey: CodeTaskKey;
}

export type QuestionDraft = ChoiceDraft | WrittenDraft | NumberDraft | CodeTaskDraft;
