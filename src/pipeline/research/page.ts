import { isUtf8 } from "node:buffer";
import { type DefaultTreeAdapterTypes, parse } from "parse5";
import { parseTarget, type SafeFetchResponse } from "../../../contracts/web-address.ts";

export interface FetchedPage {
  readonly link: string;
  readonly title: string | null;
  readonly text: string;
  readonly publishedAt: string | null;
}

export type PageRead =
  | { readonly kind: "page"; readonly page: FetchedPage }
  | { readonly kind: "unreadable"; readonly link: string; readonly reason: string };

export type PageReader = (link: string) => Promise<PageRead>;

const TRACKING = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/;

export function cleanLink(raw: string): string | null {
  try {
    const url = parseTarget(raw);
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
      if (TRACKING.test(name)) url.searchParams.delete(name);
    }
    url.hostname = url.hostname.replace(/\.$/, "");
    if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return parseTarget(url.href).href;
  } catch {
    return null;
  }
}

export const domainOf = (link: string) => new URL(link).hostname.replace(/^www\./, "");

const VIDEO_HOSTS = ["youtube.com", "youtu.be", "vimeo.com", "tiktok.com", "dailymotion.com"];

export function isVideoPage(link: string) {
  const domain = domainOf(link);
  return VIDEO_HOSTS.some((host) => domain === host || domain.endsWith(`.${host}`));
}

const OMITTED = new Set([
  "script",
  "style",
  "noscript",
  "svg",
  "nav",
  "header",
  "footer",
  "aside",
  "form",
  "template",
  "iframe",
  "button",
  "select",
]);
const BLOCKS = new Set([
  "p",
  "div",
  "li",
  "br",
  "tr",
  "td",
  "th",
  "section",
  "article",
  "main",
  "blockquote",
  "ul",
  "ol",
  "table",
  "dd",
  "dt",
  "figcaption",
  "pre",
]);
const DATES = new Set([
  "article:published_time",
  "datepublished",
  "date",
  "dc.date",
  "citation_publication_date",
]);

type Element = DefaultTreeAdapterTypes.Element;
type Pending = (DefaultTreeAdapterTypes.ChildNode | null)[];

function titleOf(node: Element) {
  return (
    node.childNodes
      .flatMap((child) => ("value" in child ? child.value : []))
      .join("")
      .trim() || null
  );
}

function dateOf(node: Element) {
  if (
    !node.attrs.some(
      (a) => ["property", "name", "itemprop"].includes(a.name) && DATES.has(a.value.toLowerCase()),
    )
  )
    return null;
  const date = Date.parse(node.attrs.find((a) => a.name === "content")?.value ?? "");
  return Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : null;
}

function visitChildren(node: Element, pieces: string[], pending: Pending) {
  const heading = /^h[1-6]$/.test(node.tagName);
  if (heading || BLOCKS.has(node.tagName)) {
    pieces.push(heading ? "\n# " : "\n");
    pending.push(null);
  }
  for (let i = node.childNodes.length - 1; i >= 0; i--) {
    const child = node.childNodes[i];
    if (child) pending.push(child);
  }
}

export function htmlToPage(link: string, html: string): FetchedPage {
  const pending: Pending = parse(html).childNodes.reverse();
  const pieces: string[] = [];
  let title: string | null = null;
  let publishedAt: string | null = null;
  while (pending.length) {
    const node = pending.pop();
    if (!node) {
      pieces.push("\n");
      continue;
    }
    if ("value" in node) {
      pieces.push(node.value);
      continue;
    }
    if (
      !("tagName" in node) ||
      OMITTED.has(node.tagName) ||
      node.attrs.some((a) => a.name === "hidden")
    )
      continue;
    if (node.tagName === "title") {
      title ??= titleOf(node);
      continue;
    }
    if (node.tagName === "meta") publishedAt ??= dateOf(node);
    visitChildren(node, pieces, pending);
  }
  const text = pieces
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter(Boolean)
    .join("\n");
  return { link, title, text, publishedAt };
}

type PageResponse = SafeFetchResponse & { charset?: string };

function decodeBody(response: PageResponse, media: string) {
  const bom = response.body[0];
  const second = response.body[1];
  const charset =
    response.charset ??
    (bom === 255 && second === 254
      ? "utf-16le"
      : bom === 254 && second === 255
        ? "utf-16be"
        : /charset\s*=\s*["']?([\w.-]+)/iu.exec(media)?.[1]) ??
    (isUtf8(response.body) ? "utf-8" : "windows-1252");
  return new TextDecoder(charset).decode(response.body);
}

export function readResponse(link: string, response: PageResponse): PageRead {
  if (cleanLink(link) === null) return { kind: "unreadable", link: "", reason: "address refused" };
  if (response.status !== 200) {
    return { kind: "unreadable", link, reason: `the page answered ${response.status}` };
  }
  const media = response.contentType ?? "";
  const type = media.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!(type.startsWith("text/") || /^application\/(?:[\w.+-]+\+)?(?:json|xml)$/u.test(type))) {
    return { kind: "unreadable", link, reason: `a ${type || "typeless"} page is not read yet` };
  }
  if (cleanLink(response.url) === null)
    return { kind: "unreadable", link, reason: "response address refused" };
  const body = decodeBody(response, media);
  return {
    kind: "page",
    page:
      type === "text/html" || type === "application/xhtml+xml"
        ? htmlToPage(link, body)
        : { link, title: null, text: body, publishedAt: null },
  };
}

export function safeFetchReader(
  fetchPage: (link: string) => Promise<SafeFetchResponse>,
): PageReader {
  return async (raw) => {
    const link = cleanLink(raw);
    if (!link) return { kind: "unreadable", link: "", reason: "address refused" };
    try {
      const response = await fetchPage(link);
      return readResponse(link, response);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { kind: "unreadable", link, reason };
    }
  };
}
