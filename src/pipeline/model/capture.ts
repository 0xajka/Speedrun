import type { Recording } from "./drivers/recorded.ts";
import { requestKey } from "./request-key.ts";
import type { ModelResponse, ModelRunner } from "./types.ts";

export interface Capture {
  runner: ModelRunner;
  recording: () => Recording;
}

export function captureAnswers(inner: ModelRunner): Capture {
  const answers = new Map<string, ModelResponse[]>();
  const runner: ModelRunner = async (request) => {
    const key = requestKey(request);
    const response = await inner(request);
    answers.set(key, [...(answers.get(key) ?? []), response]);
    return response;
  };
  return { runner, recording: () => new Map(answers) };
}
