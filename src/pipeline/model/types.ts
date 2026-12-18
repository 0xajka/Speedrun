import type { AgentId } from "../agents.ts";
export const MODEL_VENDORS = ["anthropic", "openai", "mistral"] as const;
export type ModelVendor = (typeof MODEL_VENDORS)[number];

export const RASTER_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export interface ModelImage {
  mediaType: (typeof RASTER_TYPES)[number];
  data: Uint8Array;
}

export interface ModelRequest {
  agent: AgentId;
  recordingIndex?: number;
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  thinking?: { effort: "low" | "medium" | "high" };
  cacheSystem?: boolean;
  batch?: boolean;
  carriesLearnerText?: boolean;
  learnerTextInput?:
    | "goal-text"
    | "owner-chat"
    | "owner-request"
    | "learner-answer"
    | "correction-claim";
  writerVendor?: ModelVendor;
  label: string;
  signal?: AbortSignal;
  images?: readonly ModelImage[];
  webSearch?: WebSearchCall;
}

interface WebSearchCall {
  query: string;
  results: number;
}

export interface ToolSchema {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ToolRequest extends ModelRequest {
  tool: ToolSchema;
}

export function isToolRequest(request: ModelRequest): request is ToolRequest {
  return "tool" in request && typeof request.tool === "object" && request.tool !== null;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface ModelResponse {
  text: string;
  stopReason: string;
  usage: ModelUsage;
  model: string;
}

export type ModelRunner = (request: ModelRequest) => Promise<ModelResponse>;

export type ModelDriverName = "gateway" | "byo" | "subscription-dev" | "recorded";
