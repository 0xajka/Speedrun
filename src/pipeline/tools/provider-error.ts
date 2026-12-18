import { GatewayRoutingError } from "../model/routing.ts";

export const SPEND_LIMIT_CODE = "enforced_spend_limit_reached";

export class ProviderError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly retryAfterMs: number | null;

  constructor(
    provider: string,
    status: number,
    detail: string,
    options: { code?: string | null; retryAfterMs?: number | null } = {},
  ) {
    super(`${provider} returned ${status}: ${detail.slice(0, 300)}`);
    this.name = "ProviderError";
    this.status = status;
    this.code = options.code ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

const REFUSED_STATUSES = new Set([400, 401, 402, 403, 404, 405, 413, 415, 422, 429]);

export function refusedBeforeAcceptance(error: unknown): boolean {
  return (
    error instanceof GatewayRoutingError ||
    (error instanceof ProviderError && REFUSED_STATUSES.has(error.status))
  );
}

export function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null || header.trim() === "") return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

function errorCode(body: string): string | null {
  if (body.includes(SPEND_LIMIT_CODE)) return SPEND_LIMIT_CODE;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) return null;
    const { error } = parsed;
    if (typeof error !== "object" || error === null) return null;
    const code = "code" in error ? error.code : "type" in error ? error.type : null;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

export async function providerErrorFrom(
  provider: string,
  response: Response,
  now: number = Date.now(),
): Promise<ProviderError> {
  const body = await response.text().catch(() => "");
  return new ProviderError(provider, response.status, body, {
    code: errorCode(body),
    retryAfterMs: retryAfterMs(response.headers.get("retry-after"), now),
  });
}
