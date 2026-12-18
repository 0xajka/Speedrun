import { describe, expect, it } from "vitest";
import { isFatalError } from "../../llm/errors.ts";
import { createToolLayer } from "../../tools/layer.ts";
import { modelTool } from "../../tools/model.ts";
import { captureAnswers } from "../capture.ts";
import { requestKey } from "../request-key.ts";
import type { ModelRequest, ModelResponse } from "../types.ts";
import { createRecordedDriver, RecordingMissError } from "./recorded.ts";

const usage = { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 };
const answer = (text: string): ModelResponse => ({
  text,
  stopReason: "end_turn",
  usage,
  model: "m",
});
const request: ModelRequest = {
  agent: "scriptWriter",
  model: "m",
  system: "s",
  user: "u",
  maxTokens: 10,
  label: "t",
};

describe("createRecordedDriver", () => {
  it("answers a saved request with its saved answers in order, then refuses", async () => {
    const recorded = createRecordedDriver(
      new Map([[requestKey(request), [answer("first"), answer("second")]]]),
    );
    expect(await recorded(request)).toEqual(answer("first"));
    expect((await recorded({ ...request, label: "again" })).text).toBe("second");
    await expect(recorded(request)).rejects.toBeInstanceOf(RecordingMissError);
  });

  it("refuses a request with no saved answer, and retries do not mask it", async () => {
    const recorded = createRecordedDriver(new Map([[requestKey(request), [answer("x")]]]));
    const unsaved = { ...request, user: "a prompt that changed" };
    let attempts = 0;
    const layer = createToolLayer({ driver: "recorded", unknownPrice: "throw" });
    const counted = modelTool(
      layer,
      (sent) => {
        attempts++;
        return recorded(sent);
      },
      () => undefined,
    );
    await expect(counted(unsaved)).rejects.toBeInstanceOf(RecordingMissError);
    expect(attempts).toBe(1);
    expect(isFatalError(new RecordingMissError("t", "k", 0))).toBe(true);
  });

  it("replays what captureAnswers saw from another runner", async () => {
    const seen: string[] = [];
    const capture = captureAnswers(async (sent) => {
      seen.push(sent.user);
      return answer(`reply to ${sent.user}`);
    });
    await capture.runner(request);
    await capture.runner({ ...request, user: "v" });
    const replay = createRecordedDriver(capture.recording());
    expect((await replay({ ...request, user: "v" })).text).toBe("reply to v");
    expect((await replay(request)).text).toBe("reply to u");
    expect(seen).toEqual(["u", "v"]);
  });
});
