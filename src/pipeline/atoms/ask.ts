import type { z } from "zod";
import type { AgentId } from "../agents.ts";
import { bindInputs, readMessagePattern } from "../llm/prompt-file.ts";
import type { ModelImage, ModelRunner, ToolRequest, ToolSchema } from "../model/types.ts";
import { type FencedText, wrapUntrusted } from "../prompts/untrusted.ts";
import type { Metered } from "./deps.ts";

import type { PromptBlock } from "./prompt.ts";

export class BadRecordError extends Error {
  readonly retryable = false;

  constructor(label: string, problem: string) {
    super(`${label}: the answer was not the record twice (${problem})`);
    this.name = "BadRecordError";
  }
}

export class ModelDeclinedError extends Error {
  readonly retryable = false;

  constructor(label: string) {
    super(`${label}: the model declined`);
    this.name = "ModelDeclinedError";
  }
}

export interface AgentCall<T> {
  readonly agent: AgentId;
  readonly prompt: string;
  readonly liveOnly?: boolean;
  readonly promptFolder?:
    | "atoms"
    | "research"
    | "scoping"
    | "organize"
    | "questions"
    | "practice"
    | "sealed"
    | "uploads";
  readonly model?: string;
  readonly values: Record<string, PromptBlock | FencedText>;
  readonly tool: ToolSchema;
  readonly record: z.ZodType<T>;
  readonly label: string;
  readonly maxTokens: number;
  readonly retryFeedback?: boolean;
  readonly validate?: (value: T) => string | null;
  readonly images?: readonly ModelImage[];
}

export interface AgentAnswer<T> {
  readonly value: T;
  readonly model: string;
}

const RECORD_TRIES = 2;
const REFUSAL = "refusal";

type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: string };

function parseAnswer<T>(text: string, call: AgentCall<T>): Parsed<T> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: "the answer is not JSON" };
  }
  const parsed = call.record.safeParse(json);
  if (!parsed.success) {
    const problem = call.retryFeedback
      ? parsed.error.issues
          .slice(0, 6)
          .map((issue) => {
            const field = issue.path.join(".") || "record";
            const detail = issue.code === "unrecognized_keys" ? "unexpected fields" : issue.message;
            return `${field}: ${detail}`;
          })
          .join("\n")
      : parsed.error.message;
    return { ok: false, problem };
  }
  const problem = call.validate?.(parsed.data) ?? null;
  return problem === null ? { ok: true, value: parsed.data } : { ok: false, problem };
}

function requestFor<T>(call: AgentCall<T>, model: string, signal?: AbortSignal): ToolRequest {
  const template = readMessagePattern(`${call.promptFolder ?? "atoms"}/${call.prompt}`);
  return {
    agent: call.agent,
    model,
    system: template.system,
    user: bindInputs(
      template.inputPattern,
      Object.fromEntries(
        Object.entries(call.values).map(([key, block]) => [
          key.toLowerCase(),
          typeof block === "string" ? block : block.text,
        ]),
      ),
      call.prompt,
    ),
    maxTokens: call.maxTokens,
    cacheSystem: true,
    ...(call.liveOnly && { batch: false }),
    label: call.label,
    tool: call.tool,
    ...(call.images === undefined ? {} : { images: call.images }),
    ...(signal === undefined ? {} : { signal }),
  };
}

export async function askAgent<T>(
  meter: Pick<Metered, "llm" | "modelFor" | "signal">,
  call: AgentCall<T>,
): Promise<AgentAnswer<T>> {
  const model = call.model ?? meter.modelFor(call.agent);
  return askWith(meter.llm, requestFor(call, model, meter.signal), call);
}

function retry(request: ToolRequest, index: number, feedback?: string) {
  const next = { ...request, batch: false };
  if (!feedback) return { ...next, recordingIndex: index };
  const diagnostic = wrapUntrusted("lesson-text", feedback.slice(0, 1024));
  const correction =
    "The previous record failed validation. Use this diagnostic to correct it. Return the entire record.";
  return { ...next, user: `${request.user}\n\n${correction}\n${diagnostic}` };
}

async function askWith<T>(
  llm: ModelRunner,
  request: ToolRequest,
  call: AgentCall<T>,
): Promise<AgentAnswer<T>> {
  let problem = "no answer";
  for (let attempt = 1; attempt <= RECORD_TRIES; attempt += 1) {
    const response = await llm(
      attempt === 1
        ? request
        : retry(request, attempt - 1, call.retryFeedback ? problem : undefined),
    );
    if (response.stopReason === REFUSAL) throw new ModelDeclinedError(call.label);
    if (response.stopReason === "max_tokens") {
      problem = `cut off at ${request.maxTokens} tokens`;
      continue;
    }
    const answer = parseAnswer(response.text, call);
    if (answer.ok) return { value: answer.value, model: response.model };
    problem = answer.problem;
  }
  throw new BadRecordError(call.label, problem);
}
