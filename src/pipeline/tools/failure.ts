import { GateClosedError } from "./gate.ts";
import { ProviderError, SPEND_LIMIT_CODE } from "./provider-error.ts";

type FailureKind = "willPass" | "willNotPass" | "spendLimit";

export interface SortedFailure {
  kind: FailureKind;
  rateLimited: boolean;
  retryAfterMs: number | null;
  reason: string;
}

const PASSING_STATUSES = new Set([408, 429, 529]);

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function declaredRetryable(error: unknown): boolean | null {
  if (typeof error !== "object" || error === null || !("retryable" in error)) return null;
  return typeof error.retryable === "boolean" ? error.retryable : null;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function sortFailure(error: unknown): SortedFailure {
  const reason = reasonOf(error);
  const sorted = (kind: FailureKind, rateLimited = false, retryAfterMs: number | null = null) => ({
    kind,
    rateLimited,
    retryAfterMs,
    reason,
  });
  if (error instanceof GateClosedError) return sorted("spendLimit");
  if (error instanceof ProviderError) {
    if (error.status === 429 && error.code === SPEND_LIMIT_CODE) return sorted("spendLimit", true);
    if (PASSING_STATUSES.has(error.status) || error.status >= 500) {
      return sorted("willPass", error.status === 429, error.retryAfterMs);
    }
    return sorted("willNotPass");
  }
  if (isTimeout(error)) return sorted("willPass");
  return sorted(declaredRetryable(error) === true ? "willPass" : "willNotPass");
}

export class ProviderWaitingError extends Error {
  readonly retryable = false;
  readonly key: string;
  readonly wakeAt: number | null;

  readonly beforeDispatch: boolean;

  constructor(key: string, wakeAt: number | null, reason: string, beforeDispatch = false) {
    const until =
      wakeAt === null ? "until a person acts" : `until ${new Date(wakeAt).toISOString()}`;
    super(`${key} is waiting ${until}: ${reason}`);
    this.name = "ProviderWaitingError";
    this.key = key;
    this.wakeAt = wakeAt;
    this.beforeDispatch = beforeDispatch;
  }
}
