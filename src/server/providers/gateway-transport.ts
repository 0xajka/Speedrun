import { randomUUID } from "node:crypto";
import { gatewayLoopback } from "../../framework/gateway-loopback.ts";
import { type GatewayPath, postGateway } from "../../framework/safe-fetch.ts";
import { buildGatewayChatPayload } from "../../pipeline/model/gateway-payload.ts";
import type { ModelEnvironment } from "../../pipeline/model/guard.ts";
import {
  assertGatewayPayloadRouting,
  type GatewayRoutingOptions,
  routeGatewayRequest,
} from "../../pipeline/model/routing.ts";
import { isToolRequest, type ModelRunner } from "../../pipeline/model/types.ts";
import {
  ProviderError,
  retryAfterMs,
  SPEND_LIMIT_CODE,
} from "../../pipeline/tools/provider-error.ts";

import { gatewayToolChecks, parseGatewayResponse } from "./gateway-reply.ts";

const DEFAULT_TIMEOUT_MS = 120_000;

export class GatewayConfigError extends Error {
  readonly retryable = false;

  constructor(detail: string) {
    super(`GatewayConfigError: ${detail}`);
    this.name = "GatewayConfigError";
  }
}

export interface GatewayTransportConfig extends GatewayRoutingOptions {
  readonly apiKey: string | undefined;
  readonly baseUrl?: string | undefined;
  readonly timeoutMs?: number | undefined;
  readonly send?: ((init: RequestInit, path: GatewayPath) => Promise<Response>) | undefined;
}

export function requireGatewayApiKey(apiKey: string | undefined): string {
  const trimmed = apiKey?.trim() ?? "";
  if (trimmed === "") {
    throw new GatewayConfigError(
      "AI_GATEWAY_API_KEY is unset; the gateway driver refuses to start without it",
    );
  }
  return trimmed;
}

function requireBuildEnvironment(environment: ModelEnvironment | undefined): void {
  if (
    !environment ||
    (environment.nodeEnv === "production" && environment.appEnv !== "preview") ||
    [environment.appEnv, environment.deploymentFlag].some(
      (flag) => flag === "production" || flag === "staging",
    )
  ) {
    throw new GatewayConfigError("gateway transport overrides require a build-stage environment");
  }
}

const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);
const MACHINE_CODES = new Set([
  SPEND_LIMIT_CODE,
  "quota_for_entity_exceeded",
  "rate_limited",
  "model_not_found",
]);

export class GatewayTransportError extends Error {
  readonly retryable: boolean;
  readonly kind: "cancelled" | "timeout" | "connection" | "permanent";

  constructor(kind: GatewayTransportError["kind"], requestId: string) {
    super(`GatewayTransportError: ${kind} (request ${requestId})`);
    this.name = "GatewayTransportError";
    this.kind = kind;
    this.retryable = kind === "timeout" || kind === "connection";
  }
}

function transient(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && typeof error.code === "string" && TRANSIENT_CODES.has(error.code))
    return true;
  if (error instanceof AggregateError)
    return error.errors.length > 0 && error.errors.every(transient);
  return error instanceof Error && transient(error.cause);
}

function knownErrorCode(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("error" in body)) return null;
  const error = body.error;
  if (!error || typeof error !== "object") return null;
  const code = "code" in error ? error.code : "type" in error ? error.type : null;
  return typeof code === "string" && MACHINE_CODES.has(code) ? code : null;
}

async function httpError(response: Response, id: string): Promise<ProviderError> {
  let code: string | null = null;
  if (response.status >= 400) {
    const body: unknown = await response.json().catch(() => null);
    code = knownErrorCode(body);
  } else {
    await response.body?.cancel();
  }
  return new ProviderError("gateway", response.status, `ProviderError (request ${id})`, {
    code,
    retryAfterMs: retryAfterMs(response.headers.get("retry-after"), Date.now()),
  });
}

function transportFailure(error: unknown, signal: AbortSignal, deadline: AbortSignal, id: string) {
  if (signal.aborted)
    return new GatewayTransportError(
      signal.reason === deadline.reason && deadline.aborted ? "timeout" : "cancelled",
      id,
    );
  if (error instanceof ProviderError) return error;
  return new GatewayTransportError(transient(error) ? "connection" : "permanent", id);
}

export type GatewaySend = (
  path: GatewayPath,
  payload: unknown,
  signal: AbortSignal | undefined,
) => Promise<string>;

export function createGatewaySend(
  config: GatewayTransportConfig,
  environment?: ModelEnvironment,
): GatewaySend {
  const apiKey = requireGatewayApiKey(config.apiKey);
  if (config.send || config.baseUrl !== undefined) requireBuildEnvironment(environment);
  const loopback = config.baseUrl === undefined ? undefined : gatewayLoopback(config.baseUrl);
  if (config.baseUrl !== undefined && !loopback)
    throw new GatewayConfigError(
      "AI_GATEWAY_BASE_URL must be an HTTP loopback address without credentials, query or fragment",
    );
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 2_147_483_647) {
    throw new GatewayConfigError("timeoutMs must fit a non-negative Node timer interval");
  }
  const send =
    config.send ?? ((init: RequestInit, path: GatewayPath) => postGateway(path, init, loopback));
  return async (path, payload, requestSignal) => {
    const id = randomUUID();
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = requestSignal ? AbortSignal.any([requestSignal, deadline]) : deadline;
    try {
      signal.throwIfAborted();
      const response = await send(
        {
          method: "POST",
          redirect: "manual",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "X-Request-Id": id,
          },
          body: JSON.stringify(payload),
          signal,
        },
        path,
      );
      if (!response.ok) throw await httpError(response, id);
      const body = await response.text();
      signal.throwIfAborted();
      return body;
    } catch (error) {
      throw transportFailure(error, signal, deadline, id);
    }
  };
}

export function createGatewayHttpTransport(
  config: GatewayTransportConfig,
  environment?: ModelEnvironment,
): ModelRunner {
  const send = createGatewaySend(config, environment);
  const checkTool = gatewayToolChecks();
  return async (request) => {
    const routing = routeGatewayRequest(request, config);
    const payload = buildGatewayChatPayload(request, routing);
    assertGatewayPayloadRouting(payload, routing);
    const tool = isToolRequest(request) ? checkTool(request.tool) : undefined;
    const body = await send("/v1/chat/completions", payload, request.signal);
    return parseGatewayResponse(body, routing.model, tool);
  };
}
