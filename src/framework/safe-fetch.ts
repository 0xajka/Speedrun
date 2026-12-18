import {
  parseTarget,
  SafeFetchRefused,
  type SafeFetchResponse,
} from "../../contracts/web-address.ts";
import { asRefusal, withinDeadline } from "./fetch-deadline.ts";

export {
  parseTarget,
  type SafeFetchRefusal,
  SafeFetchRefused,
  type SafeFetchResponse,
} from "../../contracts/web-address.ts";

import type { IncomingMessage } from "node:http";
import type { LookupFunction } from "node:net";
import { providerUrl } from "../../legal/hosts.ts";
import { addressSet, isPublicAddress } from "./public-address.ts";
import { readFetchedBody } from "./safe-fetch-body.ts";

export function addressFamily(address: string): number {
  return process.getBuiltinModule("node:net").isIP(address);
}

export const SAFE_FETCH_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxRedirects: 3,
  timeoutMs: 15_000,
} as const;

export type SafeFetchLimits = { [K in keyof typeof SAFE_FETCH_LIMITS]: number };

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

type CheckedAddresses = [ResolvedAddress, ...ResolvedAddress[]];

export interface SafeFetchDeps {
  resolve: (hostname: string) => Promise<ResolvedAddress[]>;
  dialTo: (checked: ResolvedAddress) => ResolvedAddress;
  limits: SafeFetchLimits;
  ca?: string;
}

type Hop<T> = { kind: "redirect"; location: string } | { kind: "done"; response: T };

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function resolveChecked(
  resolve: SafeFetchDeps["resolve"],
  hostname: string,
): Promise<CheckedAddresses> {
  const addresses = await resolve(hostname);
  const [first, ...rest] = addresses;
  if (first === undefined) throw new SafeFetchRefused("no-address", hostname);
  const blocked = addresses.find(
    (entry) => addressFamily(entry.address) !== entry.family || !isPublicAddress(entry.address),
  );
  if (blocked !== undefined) {
    throw new SafeFetchRefused("blocked-address", `${hostname} resolves to ${blocked.address}`);
  }
  return [first, ...rest];
}

function checkedLookup(deps: SafeFetchDeps, approved: CheckedAddresses): LookupFunction {
  const expected = addressSet(approved);
  return (hostname, options, callback) => {
    resolveChecked(deps.resolve, hostname).then(
      (answers) => {
        const current = addressSet(answers);
        if (current.size !== expected.size || [...current].some((key) => !expected.has(key))) {
          callback(new SafeFetchRefused("address-changed", hostname), "", 0);
          return;
        }
        const [head, ...tail] = approved;
        const first = deps.dialTo(head);
        if (options.all) callback(null, [first, ...tail.map(deps.dialTo)]);
        else callback(null, first.address, first.family);
      },
      (error: Error) => callback(error, "", 0),
    );
  };
}

interface DeploymentBypass {
  origin: string;
  token: string;
}

type ReadResponse<T> = (
  response: IncomingMessage,
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
) => T | Promise<T>;

function fetchOnce<T>(
  url: URL,
  deps: SafeFetchDeps,
  approved: CheckedAddresses,
  signal: AbortSignal,
  read: ReadResponse<T>,
  bypass?: DeploymentBypass,
): Promise<Hop<T>> {
  const hostname = url.hostname;
  return new Promise((resolve, reject) => {
    const outgoing = process.getBuiltinModule("node:https").request(
      {
        protocol: "https:",
        hostname,
        port: url.port === "" ? 443 : Number(url.port),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          accept: "*/*",
          "accept-encoding": "identity",
          ...(url.origin === bypass?.origin ? { "x-vercel-protection-bypass": bypass.token } : {}),
        },
        agent: false,
        lookup: checkedLookup(deps, approved),
        signal,
        servername: hostname,
        ...(deps.ca === undefined ? {} : { ca: deps.ca }),
      },
      async (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;
        if (REDIRECT_STATUSES.has(status) && location !== undefined) {
          response.destroy();
          resolve({ kind: "redirect", location });
          return;
        }
        try {
          resolve({
            kind: "done",
            response: await read(response, url, deps.limits.maxBytes, signal),
          });
        } catch (error) {
          reject(error);
        }
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

function createTransport<T>(
  deps: SafeFetchDeps,
  read: ReadResponse<T>,
): (url: string, bypass?: DeploymentBypass) => Promise<T> {
  return async (raw, bypass) => {
    const signal = AbortSignal.timeout(deps.limits.timeoutMs);
    let url = parseTarget(raw);
    for (let redirects = 0; ; redirects += 1) {
      const approved = await withinDeadline(
        resolveChecked(deps.resolve, url.hostname),
        signal,
        url,
      );
      const hop = await withinDeadline(
        fetchOnce(url, deps, approved, signal, read, bypass),
        signal,
        url,
      ).catch((error: unknown) => {
        throw asRefusal(error, signal, url);
      });
      if (hop.kind === "done") return hop.response;
      if (redirects === deps.limits.maxRedirects) {
        throw new SafeFetchRefused(
          "too-many-redirects",
          `${raw} redirected more than ${redirects} times`,
        );
      }
      url = parseTarget(hop.location, url);
    }
  };
}

async function resolveWithDns(hostname: string): Promise<ResolvedAddress[]> {
  const { lookup } = process.getBuiltinModule("node:dns/promises");
  const answers = await lookup(hostname, { all: true, order: "verbatim" });
  return answers.map((answer) => ({
    address: answer.address,
    family: answer.family === 6 ? 6 : 4,
  }));
}

export function createSafeFetch(deps: SafeFetchDeps) {
  return createTransport<SafeFetchResponse>(deps, readFetchedBody);
}

export function createStatusProbe(deps: SafeFetchDeps) {
  return createTransport(deps, (response, url) => {
    response.destroy();
    return { url: url.href, status: response.statusCode ?? 0 };
  });
}

const defaults: SafeFetchDeps = {
  resolve: resolveWithDns,
  dialTo: (checked) => checked,
  limits: SAFE_FETCH_LIMITS,
};

export const safeFetch = createSafeFetch(defaults);
export const safeFetchStatus = createStatusProbe(defaults);

export type GatewayPath = "/v1/chat/completions" | "/v1/embeddings" | "/v1/images/generations";

export function postGateway(path: GatewayPath, init: RequestInit, at?: URL): Promise<Response> {
  const post: RequestInit = { ...init, method: "POST", redirect: "manual" };
  if (at) {
    const joined = [at.pathname.replace(/^\/+|\/+$/g, ""), path.slice(1)].filter(Boolean).join("/");
    return fetch(`http://127.0.0.1:${at.port || "80"}/${joined}`, post);
  }
  return fetch(providerUrl("vercel", path), post);
}

const postOnce = { method: "POST", redirect: "error" } as const;

export function postElevenLabsSpeech(voice: string, init: RequestInit): Promise<Response> {
  if (!/^[a-zA-Z0-9]{10,64}$/u.test(voice)) throw new Error("Invalid voiceId");
  const path = `/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`;
  return fetch(providerUrl("elevenlabs", path), { ...init, ...postOnce });
}
