export type SafeFetchRefusal =
  | "invalid-url"
  | "not-https"
  | "credentials-in-url"
  | "address-changed"
  | "invalid-content-type"
  | "content-encoding"
  | "no-address"
  | "blocked-address"
  | "too-many-redirects"
  | "too-large"
  | "timeout";

export class SafeFetchRefused extends Error {
  readonly reason: SafeFetchRefusal;

  constructor(reason: SafeFetchRefusal, detail: string) {
    super(`safeFetch refused (${reason}): ${detail}`);
    this.name = "SafeFetchRefused";
    this.reason = reason;
  }
}

export interface SafeFetchResponse {
  url: string;
  status: number;
  contentType: string | null;
  charset?: string;
  body: Buffer;
}

const PUBLIC_NAME = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z](?:[a-z\d-]{0,61}[a-z\d])?$/i;
const INTERNAL_SUFFIX = /(?:^|\.)(?:localhost|local|internal|localdomain|home\.arpa)$/;

export function parseTarget(raw: string, base?: URL): URL {
  if (raw.length >= 2000) throw new SafeFetchRefused("invalid-url", "address too long");
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    throw new SafeFetchRefused("invalid-url", "malformed address");
  }
  if (url.protocol !== "https:") throw new SafeFetchRefused("not-https", url.protocol);
  if (url.username !== "" || url.password !== "") {
    throw new SafeFetchRefused("credentials-in-url", url.host);
  }
  const hostname = url.hostname.replace(/\.$/, "");
  if (hostname.length > 253 || !PUBLIC_NAME.test(hostname) || INTERNAL_SUFFIX.test(hostname)) {
    throw new SafeFetchRefused("blocked-address", hostname);
  }
  if (url.href.length >= 2000) throw new SafeFetchRefused("invalid-url", "address too long");
  return url;
}
