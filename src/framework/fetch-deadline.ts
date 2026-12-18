import { SafeFetchRefused } from "../../contracts/web-address.ts";

export function asRefusal(error: unknown, signal: AbortSignal, url: URL): unknown {
  if (error instanceof SafeFetchRefused) return error;
  if (signal.aborted) return new SafeFetchRefused("timeout", url.href);
  return error;
}

export function withinDeadline<T>(work: Promise<T>, signal: AbortSignal, url: URL): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new SafeFetchRefused("timeout", url.href));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}
