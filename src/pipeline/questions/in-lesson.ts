import type { TopicBank } from "./bank.ts";
import { formLabel } from "./types.ts";

const CHECK_FORMS = ["application", "recall", "tell_apart"] as const;

export interface LessonCheck {
  readonly topicId: string;
  readonly stem: string;
  readonly form: string;
  readonly atomIds: readonly string[];
}

export function lessonChecks(
  banks: readonly { readonly topicId: string; readonly bank: TopicBank }[],
): LessonCheck[] {
  return banks.flatMap(({ topicId, bank }) => {
    const choices = bank.questions.filter(
      ({ draft }) => draft.type === "choice" && !draft.plan.disputed,
    );
    const pick = CHECK_FORMS.flatMap((form) =>
      choices.filter(({ draft }) => draft.plan.form === form),
    )[0];
    return pick === undefined
      ? []
      : [
          {
            topicId,
            stem: pick.draft.stem,
            form: formLabel(pick.draft.plan),
            atomIds: pick.draft.plan.atomIds,
          },
        ];
  });
}
