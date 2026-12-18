import { requestKey } from "../request-key.ts";
import type { ModelResponse, ModelRunner } from "../types.ts";

export type Recording = ReadonlyMap<string, readonly ModelResponse[]>;

export class RecordingMissError extends Error {
  readonly retryable = false;
  readonly key: string;

  constructor(label: string, key: string, answered: number) {
    super(
      `recorded driver: no saved answer ${answered + 1} for ${label} (request ${key.slice(0, 12)})`,
    );
    this.name = "RecordingMissError";
    this.key = key;
  }
}

export function createRecordedDriver(recording: Recording): ModelRunner {
  const answered = new Map<string, number>();
  return async (request) => {
    const key = requestKey(request);
    const count = request.recordingIndex ?? answered.get(key) ?? 0;
    const answer = recording.get(key)?.[count];
    if (!answer) throw new RecordingMissError(request.label, key, count);
    answered.set(key, count + 1);
    return answer;
  };
}
