import type { GatewayProviderOptions, GatewayRouting } from "./routing.ts";
import { GatewayRoutingError } from "./routing.ts";
import { isToolRequest, type ModelRequest } from "./types.ts";

type GatewayContentPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image_url"; readonly [imageUrl]: { readonly url: string } };

interface GatewayChatMessage {
  readonly role: "system" | "user";
  readonly content: string | readonly GatewayContentPart[];
}

type GatewayToolDefinition =
  | {
      readonly type: "function";
      readonly function: {
        readonly name: string;
        readonly description: string;
        readonly parameters: Record<string, unknown>;
      };
    }
  | {
      readonly type: "vercel:exa_search";
      readonly config: { readonly query: string; readonly [numResults]: number };
    };

const maxTokens = "max_tokens";
const toolChoice = "tool_choice";
const imageUrl = "image_url";
const numResults = "num_results";

export interface GatewayChatPayload {
  readonly model: string;
  readonly [maxTokens]: number;
  readonly messages: readonly GatewayChatMessage[];
  readonly reasoning?: { readonly effort: "low" | "medium" | "high" };
  readonly tools?: readonly GatewayToolDefinition[];
  readonly [toolChoice]?:
    | {
        readonly type: "function";
        readonly function: { readonly name: string };
      }
    | "required";
  readonly providerOptions: {
    readonly gateway: GatewayProviderOptions;
  };
}

function userContent(request: ModelRequest): GatewayChatMessage["content"] {
  if (request.images === undefined || request.images.length === 0) return request.user;
  return [
    { type: "text", text: request.user },
    ...request.images.map((image) => ({
      type: "image_url" as const,
      [imageUrl]: {
        url: `data:${image.mediaType};base64,${Buffer.from(image.data).toString("base64")}`,
      },
    })),
  ];
}

function toolsFor(request: ModelRequest) {
  if (request.webSearch !== undefined) {
    if (isToolRequest(request)) {
      throw new GatewayRoutingError("a web search call returns text, not a forced tool");
    }
    const config = { query: request.webSearch.query, [numResults]: request.webSearch.results };
    return {
      tools: [{ type: "vercel:exa_search" as const, config }],
      [toolChoice]: "required" as const,
    };
  }
  if (!isToolRequest(request)) return {};
  const { name, description, input_schema: parameters } = request.tool;
  return {
    tools: [
      {
        type: "function" as const,
        function: { name, description, parameters },
      },
    ],
    [toolChoice]: { type: "function" as const, function: { name } },
  };
}

export function buildGatewayChatPayload(
  request: ModelRequest,
  routing: GatewayRouting,
): GatewayChatPayload {
  const messages: GatewayChatMessage[] = [
    { role: "system", content: request.system },
    { role: "user", content: userContent(request) },
  ];
  return {
    model: routing.model,
    [maxTokens]: request.maxTokens,
    messages,
    ...(request.thinking ? { reasoning: { effort: request.thinking.effort } } : {}),
    ...toolsFor(request),
    providerOptions: routing.providerOptions,
  };
}
