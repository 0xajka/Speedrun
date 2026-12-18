import { describe, expect, it } from "vitest";
import { z } from "zod";
import { captureAnswers } from "../model/capture.ts";
import { createRecordedDriver } from "../model/drivers/recorded.ts";
import { parseRecording, serializeRecording } from "../model/recording-file.ts";
import { type AgentCall, askAgent, BadRecordError, ModelDeclinedError } from "./ask.ts";
import { scriptedDeps } from "./fixtures/scripted.ts";
import { PromptBlock } from "./prompt.ts";
import { toolFor } from "./records.ts";

const record = z.strictObject({ answer: z.string().min(1) });
const config: AgentCall<z.infer<typeof record>> = {
  agent: "questionSolver",
  promptFolder: "sealed",
  prompt: "solve-from-narration-v1.md",
  label: "solve",
  maxTokens: 1000,
  values: { material: PromptBlock.fenced("course", "What is the unit?") },
  tool: toolFor("answer", "One unit", record),
  record,
  retryFeedback: true,
};
const good = { answer: "metres" };

describe("targeted validation retries", () => {
  it("preserves the first prompt and retry index for unchanged call sites", async () => {
    const { metered, asked } = scriptedDeps((_r, i) => ({ record: i === 1 ? {} : good }));
    await askAgent(metered, { ...config, retryFeedback: false });
    expect(asked[1]).toEqual({ ...asked[0], recordingIndex: 1, batch: false });
  });

  it.each([true, false])("replays a captured repair with feedback %s", async (retryFeedback) => {
    const { metered, runner } = scriptedDeps((_r, i) => ({ record: i === 1 ? {} : good }));
    const capture = captureAnswers(runner);
    const call = { ...config, retryFeedback };
    const actual = await askAgent({ ...metered, llm: capture.runner }, call);
    const recording = parseRecording(serializeRecording(capture.recording()));
    const llm = createRecordedDriver(recording);
    expect(await askAgent({ ...metered, llm }, call)).toEqual(actual);
    expect(actual.value).toEqual(good);
  });

  it.each([
    [{ text: "not a record" }, "not JSON"],
    [{ record: { answer: 5 } }, "answer:"],
    [{ record: { answer: "metres", unknownKey: true } }, "unexpected fields"],
    [{ stopReason: "max_tokens" }, "cut off at 1000 tokens"],
  ] as const)(
    "identifies a failed record without inserting it into the system message",
    async (bad, reason) => {
      const { metered, asked } = scriptedDeps((_r, i) => (i === 1 ? bad : { record: good }));
      const reply = await askAgent(metered, config);
      expect(reply.value).toEqual(good);
      expect(asked).toHaveLength(2);
      expect(asked[1]).toMatchObject({ batch: false, system: asked[0]?.system });
      expect(asked[1]).not.toHaveProperty("recordingIndex");
      expect(asked[1]?.user.startsWith(asked[0]?.user ?? "")).toBe(true);
      expect(asked[1]?.user).toContain(reason);
      expect(asked[1]?.user).not.toContain("unknownKey");
      expect(metered.costs).toHaveLength(2);
    },
  );

  it("bounds and fences application diagnostics and still requires a valid second answer", async () => {
    const { metered, asked } = scriptedDeps(() => ({ record: good }));
    const problem = `Outside content${".".repeat(5000)}end-marker`;
    await expect(askAgent(metered, { ...config, validate: () => problem })).rejects.toThrow(
      BadRecordError,
    );
    expect(asked).toHaveLength(2);
    const extra = asked[1]?.user.slice(asked[0]?.user.length);
    expect(extra).toMatch(/<untrusted-([a-f0-9]{24})>\nOutside content\.+\n<\/untrusted-\1>$/u);
    expect(extra).not.toContain("end-marker");
    expect(asked[1]?.system).not.toContain("Outside content");
  });

  it("returns a refusal without attempting a repair", async () => {
    const { metered, asked } = scriptedDeps(() => ({ stopReason: "refusal" }));
    await expect(askAgent(metered, config)).rejects.toThrow(ModelDeclinedError);
    expect(asked).toHaveLength(1);
  });
});
