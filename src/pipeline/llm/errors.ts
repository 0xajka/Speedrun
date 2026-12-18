const RETRYABLE_STATUSES = new Set([408, 429]);

export function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status) || status >= 500;
}

export class SpendCapError extends Error {
  readonly retryable = false;
  readonly spentUsd: number;
  readonly capUsd: number;

  constructor(spentUsd: number, capUsd: number) {
    super(`spend cap reached: $${spentUsd.toFixed(4)} spent, hard cap $${capUsd.toFixed(2)}`);
    this.name = "SpendCapError";
    this.spentUsd = spentUsd;
    this.capUsd = capUsd;
  }
}

export function isFatalError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "retryable" in error && error.retryable === false
  );
}
