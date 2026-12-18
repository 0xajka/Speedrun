import { createHash } from "node:crypto";
import type { JsonValue } from "../store/types.ts";
import type { BankedQuestion } from "./bank.ts";
import { codeKeyRecord } from "./code-task.ts";
import type { QuestionDraft } from "./types.ts";

export interface QuestionRow {
  readonly type: string;
  readonly form: BankedQuestion["draft"]["plan"]["form"];
  readonly stem: string;
  readonly options: JsonValue | null;
  readonly key: JsonValue | null;
  readonly rubric: JsonValue | null;
  readonly explanation: string;
  readonly inputsFingerprint: string;
  readonly madeBy: BankedQuestion["madeBy"];
  readonly checkedBy: BankedQuestion["checkedBy"];
  readonly atomIds: readonly string[];
}

function shape(draft: QuestionDraft): Pick<QuestionRow, "options" | "key" | "rubric"> {
  if (draft.type === "choice") {
    return {
      options: draft.options.map((option) => ({
        id: option.id,
        text: option.text,
        whyWrong: option.whyWrong,
        sourceAtomId: option.sourceAtomId,
      })),
      key: draft.key,
      rubric: null,
    };
  }
  if (draft.type === "written") {
    return {
      options: null,
      key: { modelAnswer: draft.modelAnswer },
      rubric: draft.rubric.map((line) => ({ atomId: line.atomId, statement: line.statement })),
    };
  }
  if (draft.type === "code") {
    return { options: null, key: codeKeyRecord(draft.codeKey), rubric: null };
  }
  return {
    options: null,
    key: {
      formula: draft.numberKey.formula,
      unit: draft.numberKey.unit,
      tolerance: draft.numberKey.tolerance,
      template: draft.numberKey.template,
      variants: draft.numberKey.variants.map((variant) => ({
        givens: { ...variant.givens },
        key: variant.key,
      })),
    },
    rubric: null,
  };
}

export function questionRow(banked: BankedQuestion): QuestionRow {
  const { draft } = banked;
  const parts = shape(draft);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ stem: draft.stem, ...parts, atoms: draft.plan.atomIds }))
    .digest("hex");
  return {
    type: draft.type,
    form: draft.plan.form,
    stem: draft.stem,
    ...parts,
    explanation: draft.explanation,
    inputsFingerprint: fingerprint,
    madeBy: banked.madeBy,
    checkedBy: banked.checkedBy,
    atomIds: draft.plan.atomIds,
  };
}
