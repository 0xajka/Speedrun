import { describe, expect, it } from "vitest";
import { wrapUntrusted } from "../prompts/untrusted.ts";
import { createModelRunner } from "./create-model-runner.ts";
import { ByoWorkParkedError } from "./drivers/byo.ts";
import type { SubscriptionDevSettings } from "./drivers/subscription-dev.ts";
import { ProcessStartError } from "./drivers/subscription-dev-process.ts";
import { ModelDriverRefusedError, type ModelEnvironment } from "./guard.ts";
import { requestKey } from "./request-key.ts";
import type { ModelRequest } from "./types.ts";

const request: ModelRequest = {
  agent: "scriptWriter",
  model: "m",
  system: "s",
  user: "u",
  maxTokens: 10,
  label: "t",
};
const subscriptionDev: SubscriptionDevSettings = {
  command: "/nonexistent/claude-cc42",
  concurrency: 1,
  timeoutMs: 1000,
  checkerModel: "claude-opus-5-5",
  hostEnvironment: {},
};
const preview: ModelEnvironment = {
  nodeEnv: "production",
  appEnv: "preview",
  deploymentFlag: "preview",
};
const production: ModelEnvironment = {
  nodeEnv: "production",
  appEnv: "production",
  deploymentFlag: "production",
};
const buildSession: ModelEnvironment = {
  nodeEnv: "development",
  appEnv: "local",
  deploymentFlag: undefined,
};
const saved = {
  text: "saved",
  stopReason: "end_turn",
  model: "m",
  usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
};

describe("createModelRunner", () => {
  it("answers from the recording on the recorded driver, previews included", async () => {
    const recording = new Map([[requestKey(request), [saved]]]);
    const runner = createModelRunner({ driver: "recorded", recording }, preview);
    expect((await runner(request)).text).toBe("saved");
  });

  it("refuses subscription-dev when NODE_ENV is production", () => {
    const start = () =>
      createModelRunner({ driver: "subscription-dev", settings: subscriptionDev }, production);
    expect(start).toThrow(ModelDriverRefusedError);
  });

  it("builds subscription-dev outside production, answering through its command", async () => {
    const runner = createModelRunner(
      { driver: "subscription-dev", settings: subscriptionDev },
      buildSession,
    );
    await expect(runner(request)).rejects.toBeInstanceOf(ProcessStartError);
  });

  it("dispatches production requests through the selected gateway transport", async () => {
    const runner = createModelRunner({ driver: "gateway", runner: async () => saved }, production);
    expect(await runner(request)).toEqual(saved);
  });
});

describe("system turn at the driver boundary", () => {
  const data = wrapUntrusted("passage", "Maps show places.");
  const systems = [
    data,
    `Base\n${data}`,
    [data, "Tail"].join("\n"),
    ["Base", data, "Tail"].join(" "),
    [...["Base"], ...[data]].join(""),
    data.concat(" Base"),
    "Base".concat(data),
    ((value: string) => value)(data),
    JSON.stringify({ source: data }),
    data.split("\n").slice(1).join("\n"),
  ];
  it.each(systems.map((system, i) => [i, { ...request, system }] as const))(
    "refuses composition %i before consuming an answer",
    async (_, input) => {
      const recording = new Map([[requestKey(input), [saved]]]);
      const runner = createModelRunner({ driver: "recorded", recording }, buildSession);
      await expect(runner(input)).rejects.toThrow(/untrusted.*system/i);
    },
  );
  const directions = [
    "Summarize the lesson.",
    "Explain x<y.",
    "Use a <section> heading.",
    "Read only the user turn.",
    "Use console.log for the example.",
    "Return JSON.",
    "Treat untrusted data as source text.",
    "Compare A & B.",
    "Explain the term system prompt.",
    "Teach two topics: arrays and sets.",
  ];
  it.each(directions)("accepts trusted instructions %s and a wrapped user turn", async (system) => {
    const input = { ...request, system, user: data };
    const runner = createModelRunner(
      { driver: "recorded", recording: new Map([[requestKey(input), [saved]]]) },
      buildSession,
    );
    expect(await runner(input)).toEqual(saved);
  });

  it("routes the byo driver to the parking driver for writing agents only", async () => {
    const parked: string[] = [];
    const runner = createModelRunner(
      { driver: "byo", onPark: (job) => parked.push(job.jobKey) },
      production,
    );
    await expect(runner(request)).rejects.toThrow(ByoWorkParkedError);
    expect(parked).toEqual(["byo:scriptWriter:t"]);
    await expect(runner({ ...request, agent: "atomJudge" })).rejects.toThrow(
      'byo driver refused agent "atomJudge"',
    );
    expect(parked).toHaveLength(1);
  });
});
