import { isDeepStrictEqual } from "node:util";
import { type BrowserContext, type CDPSession, chromium, type Page } from "playwright";
import {
  type BlockedAction,
  type Check,
  type DomCheck,
  type DriverInput,
  type DriverReport,
  driverInput,
} from "./contract.ts";
import { browserEnv } from "./policy.ts";

const INPUT_LIMIT = 4_000_000;

async function readInput(): Promise<DriverInput> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > INPUT_LIMIT) throw new Error("driver: input is larger than the limit");
    chunks.push(bytes);
  }
  return driverInput.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

function domCheck(check: DomCheck): boolean {
  const found = Array.from(document.querySelectorAll(check.selector));
  if (check.kind === "count") return found.length === check.equals;
  if (check.kind === "text")
    return found.some((element) => (element.textContent ?? "").includes(check.includes));
  return (
    found.length > 0 &&
    found.every(
      (element) =>
        getComputedStyle(element).getPropertyValue(check.property).trim() === check.equals,
    )
  );
}

function callNamed(this: Record<string, unknown>, name: string, args: unknown[]): unknown {
  const target = this[name];
  return typeof target === "function" ? Reflect.apply(target, undefined, args) : undefined;
}

interface Worlds {
  readonly session: CDPSession;
  readonly isolated: number;
  readonly global: string;
}

async function openWorlds(context: BrowserContext, page: Page): Promise<Worlds> {
  const session = await context.newCDPSession(page);
  const { frameTree } = await session.send("Page.getFrameTree");
  const { executionContextId } = await session.send("Page.createIsolatedWorld", {
    frameId: frameTree.frame.id,
    worldName: "solution-check",
  });
  const { result } = await session.send("Runtime.evaluate", { expression: "globalThis" });
  if (result.objectId === undefined) throw new Error("driver: the page has no global object");
  return { session, isolated: executionContextId, global: result.objectId };
}

async function runCheck(worlds: Worlds, check: Check): Promise<boolean> {
  if (check.kind === "returns") {
    const answer = await worlds.session.send("Runtime.callFunctionOn", {
      functionDeclaration: callNamed.toString(),
      objectId: worlds.global,
      arguments: [{ value: check.function }, { value: check.args }],
      returnByValue: true,
      awaitPromise: true,
    });
    return (
      answer.exceptionDetails === undefined && isDeepStrictEqual(answer.result.value, check.equals)
    );
  }
  const answer = await worlds.session.send("Runtime.callFunctionOn", {
    functionDeclaration: domCheck.toString(),
    executionContextId: worlds.isolated,
    arguments: [{ value: check }],
    returnByValue: true,
  });
  return answer.exceptionDetails === undefined && answer.result.value === true;
}

async function runChecks(context: BrowserContext, page: Page, checks: readonly Check[]) {
  const worlds = await openWorlds(context, page).catch(() => null);
  const results: boolean[] = [];
  for (const check of checks) {
    results.push(worlds === null ? false : await runCheck(worlds, check).catch(() => false));
  }
  return results;
}

const withoutFragment = (url: string) => url.split("#")[0];

async function within<T>(
  limitMs: number | undefined,
  work: () => Promise<T>,
  late: () => T,
): Promise<T> {
  if (limitMs === undefined) return work();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late()), limitMs);
  });
  try {
    return await Promise.race([work(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function serveOnlyTheDocument(
  context: BrowserContext,
  { policy, document }: DriverInput,
  blocked: Set<BlockedAction>,
) {
  return context.route("**/*", (route) => {
    if (route.request().url() === policy.origin) {
      return route.fulfill({
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          ...(policy.csp === null ? {} : { "content-security-policy": policy.csp }),
        },
        body: document,
      });
    }
    if (policy.otherRequests === "continue") return route.continue();
    blocked.add("request");
    return route.abort("blockedbyclient");
  });
}

async function checkSolution(input: DriverInput): Promise<DriverReport> {
  const { policy } = input;
  const browser = await chromium
    .launch({
      chromiumSandbox: true,
      headless: true,
      env: browserEnv(input.home),
      args: policy.args,
      timeout: 0,
    })
    .catch(() => null);
  if (browser === null) return { ran: false, failure: "launch" };
  const context = await browser.newContext({
    offline: policy.offline,
    serviceWorkers: policy.serviceWorkers,
    acceptDownloads: false,
    permissions: policy.permissions,
  });
  const blocked = new Set<BlockedAction>();
  let crashed = false;
  await serveOnlyTheDocument(context, input, blocked);
  const page = await context.newPage();
  context.on("page", (other) => {
    blocked.add("popup");
    other.close().catch(() => undefined);
  });
  page.on("download", () => blocked.add("download"));
  page.on("dialog", (dialog) => {
    blocked.add("dialog");
    dialog.dismiss().catch(() => undefined);
  });
  page.on("crash", () => {
    crashed = true;
  });
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && withoutFragment(frame.url()) !== policy.origin)
      blocked.add("navigation");
  });
  const finished = (checks: boolean[], timedOut: boolean): DriverReport => ({
    ran: true,
    checks,
    blocked: [...blocked].sort(),
    crashed,
    timedOut,
  });
  const loadAndCheck = async (): Promise<DriverReport> => {
    const loaded = await page
      .goto(policy.origin, { waitUntil: "load", timeout: 0 })
      .then(() => true)
      .catch(() => false);
    if (!loaded && !crashed && blocked.size === 0) return { ran: false, failure: "load" };
    return finished(loaded && !crashed ? await runChecks(context, page, input.checks) : [], false);
  };
  return within(input.pageTimeMs, loadAndCheck, () => finished([], true));
}

if (import.meta.main) {
  const report = await checkSolution(await readInput());
  process.stdout.write(`${JSON.stringify(report)}\n`);
}
