import { environment } from "../../../contracts/environment-names.ts";
import type { Policy, SolutionCheckRequest } from "./contract.ts";

export interface Limits {
  readonly timeMs: number;
  readonly memoryMb: number;
}

export const DEFAULT_LIMITS: Limits = { timeMs: 30_000, memoryMb: 768 };
const PAGE_HEAP_MB = 256;

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "sandbox allow-scripts",
].join("; ");

export const STRICT_POLICY: Policy = {
  origin: "http://solution.invalid/",
  args: [
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    `--js-flags=--max-old-space-size=${PAGE_HEAP_MB}`,
  ],
  offline: true,
  serviceWorkers: "block",
  csp: CONTENT_SECURITY_POLICY,
  otherRequests: "abort",
  permissions: [],
};

export function pageDocument(code: SolutionCheckRequest["code"]): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<style>${code.css}</style></head><body>`,
    code.html,
    `<script>${code.javascript}</script></body></html>`,
  ].join("");
}

export function sandboxEnv(home: string, browsers: string): NodeJS.ProcessEnv {
  const withoutNodeEnv: Record<string, string> = {
    [environment.home]: home,
    [environment.tmpdir]: home,
    [environment.playwrightBrowsersPath]: browsers,
  };
  return withoutNodeEnv as NodeJS.ProcessEnv;
}

export function browserEnv(home: string): Readonly<Record<string, string>> {
  return { [environment.home]: home, [environment.tmpdir]: home };
}
