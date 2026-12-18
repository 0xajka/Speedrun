import { isUtf8 } from "node:buffer";
import { MIMEType } from "node:util";
import { TextDecoder } from "@kayahr/text-encoding";
import { fileTypeFromBuffer } from "file-type";
import { html } from "parse5";
import { SaxesParser } from "saxes";

const HTML_NAMES: ReadonlySet<string> = new Set(Object.values(html.TAG_NAMES));
const GENERIC_XML = new Set(["text/xml", "application/xml"]);
const COURSE_ENCODINGS = new Set([
  "utf-8",
  "utf-16le",
  "utf-16be",
  "big5",
  "euc-jp",
  "euc-kr",
  "gb18030",
  "gbk",
  "iso-2022-jp",
  "shift_jis",
  "ibm866",
  "koi8-r",
  "koi8-u",
  "macintosh",
  "x-mac-cyrillic",
  "iso-8859-2",
  "iso-8859-3",
  "iso-8859-4",
  "iso-8859-5",
  "iso-8859-6",
  "iso-8859-7",
  "iso-8859-8",
  "iso-8859-8-i",
  "iso-8859-10",
  "iso-8859-13",
  "iso-8859-14",
  "iso-8859-15",
  "iso-8859-16",
  "windows-874",
  "windows-1250",
  "windows-1251",
  "windows-1252",
  "windows-1253",
  "windows-1254",
  "windows-1255",
  "windows-1256",
  "windows-1257",
  "windows-1258",
]);
const MISMATCH = "Body does not match the declared media type";

export function isTextMedia(type: string): boolean {
  return (
    type.startsWith("text/") ||
    (type.startsWith("application/") &&
      (GENERIC_XML.has(type) ||
        type.endsWith("+xml") ||
        type.endsWith("+json") ||
        type === "application/json" ||
        type === "application/javascript" ||
        type === "application/ecmascript"))
  );
}

function markEncoding(body: Buffer): string | undefined {
  if (body[0] === 255 && body[1] === 254) return "utf-16le";
  if (body[0] === 254 && body[1] === 255) return "utf-16be";
  if (body.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) return "utf-8";
  return undefined;
}

function zeroByteEncoding(body: Buffer): string | undefined {
  if (body[0] === 0 && body[1] && body[2] === 0 && body[3]) return "utf-16be";
  if (body[0] && body[1] === 0 && body[2] && body[3] === 0) return "utf-16le";
  return undefined;
}

function markupEncoding(body: Buffer, mime: MIMEType | undefined): string | undefined {
  const prefix = body.toString("latin1", 0, 1024);
  const xmlEncoding = /^\s*<\?xml\s+[^?]*\bencoding=["']([^"']+)["']/i.exec(prefix)?.[1];
  if (xmlEncoding) return xmlEncoding;
  if (mime?.essence !== "text/html" && !prefix.trimStart().startsWith("<")) return undefined;
  return /<meta\s+[^>]*?\bcharset\s*=\s*["']?([\w.-]+)/i.exec(prefix)?.[1] || undefined;
}

function textEncoding(body: Buffer, mime: MIMEType | undefined): string {
  const declared = mime?.params.get("charset") || undefined;
  return (
    markEncoding(body) ??
    declared ??
    zeroByteEncoding(body) ??
    markupEncoding(body, mime) ??
    (isUtf8(body) ? "utf-8" : "windows-1252")
  );
}

export function decodeFetchedText(body: Buffer, charset = "utf-8"): string {
  const decoder = new TextDecoder(charset, { fatal: true });
  if (!COURSE_ENCODINGS.has(decoder.encoding)) throw new Error("Unsupported course charset");
  return decoder.decode(body);
}

function rootMedia(local: string, uri: string): string {
  if (local === "html" && uri === html.NS.HTML) return "application/xhtml+xml";
  if (local === "rss" && !uri) return "application/rss+xml";
  if (local === "feed" && uri === "http://www.w3.org/2005/Atom") return "application/atom+xml";
  if (!uri && (HTML_NAMES.has(local.toLowerCase()) || local.includes("-"))) return "text/html";
  return "application/xml";
}

function xmlMedia(text: string): string | undefined {
  const parser = new SaxesParser({ xmlns: true });
  let root: string | undefined;
  parser.on("opentagstart", ({ name }) => {
    if (!root && name.split(":").at(-1)?.toLowerCase() === "svg") root = "image/svg+xml";
  });
  parser.on("opentag", ({ local, uri }) => {
    root ??= rootMedia(local, uri);
  });
  try {
    for (let offset = 0; offset < text.length && !root; offset += 1024)
      parser.write(text.slice(offset, offset + 1024));
  } catch {
    return root;
  }
  return root;
}

function parsedMarkupMedia(raw: string, declared: string | undefined): string | undefined {
  const type = xmlMedia(raw);
  if (type === "application/xml" && declared === "text/html" && !raw.startsWith("<?xml"))
    return "text/html";
  if (type === "application/xml" && declared && GENERIC_XML.has(declared)) return declared;
  if (type === "application/xhtml+xml" && declared === "text/html") return declared;
  return type;
}

function looksLikeHtml(raw: string): boolean {
  if (!raw.startsWith("<")) return false;
  const tag = /<([a-z][\w-]*)(?=[\s/>])/i.exec(raw)?.[1]?.toLowerCase();
  return (
    /^<!doctype\s+html\b/i.test(raw) ||
    (tag !== undefined && (HTML_NAMES.has(tag) || tag.includes("-"))) ||
    raw.startsWith("<!--")
  );
}

function markupMedia(raw: string, declared: string | undefined): string | undefined {
  const parsed = raw.startsWith("<") ? parsedMarkupMedia(raw, declared) : undefined;
  if (parsed) return parsed;
  if (declared === "text/html" && /<[!/?a-z]|&(?:#\w+|[a-z]+);/i.test(raw)) return "text/html";
  return looksLikeHtml(raw) ? "text/html" : undefined;
}

function jsonMedia(text: string, raw: string, declared: string | undefined): string | undefined {
  const expectsJson = declared === "application/json" || declared?.endsWith("+json");
  if (!expectsJson && !/^[{[]/.test(raw)) return undefined;
  try {
    JSON.parse(text);
    return expectsJson && declared ? declared : "application/json";
  } catch {
    return "text/plain";
  }
}

function declaredTextMedia(declared: string | undefined): string {
  if (
    declared &&
    (declared.startsWith("text/") ||
      declared === "application/javascript" ||
      declared === "application/ecmascript") &&
    !["text/html", "text/xml"].includes(declared)
  )
    return declared;
  return "text/plain";
}

function textMedia(text: string, declared: string | undefined): string {
  if (/\p{Cc}/u.test(text.replace(/[\t\n\r\f]/g, ""))) throw new Error(MISMATCH);
  const raw = text.trimStart();
  return (
    markupMedia(raw, declared) ?? jsonMedia(text, raw, declared) ?? declaredTextMedia(declared)
  );
}

function emptyBody(declared: string | undefined): { contentType: string | null } {
  if (declared && !isTextMedia(declared) && declared !== "application/octet-stream")
    throw new Error(MISMATCH);
  return { contentType: null };
}

export async function inspectFetchedContent(
  body: Buffer,
  contentType: string | undefined,
  maxBytes: number,
  signal: AbortSignal,
): Promise<{ contentType: string | null; charset?: string }> {
  const mime = contentType ? new MIMEType(contentType) : undefined;
  const declared = mime?.essence === "image/jpg" ? "image/jpeg" : mime?.essence;
  if (declared === "image/svg+xml") throw new Error("SVG is not a course source");
  if (!body.length) return emptyBody(declared);
  const signature = await fileTypeFromBuffer(body, { maxBufferSize: maxBytes, signal });
  const specific = declared !== undefined && declared !== "application/octet-stream";
  if (signature && !isTextMedia(signature.mime)) {
    if (signature.mime === "image/svg+xml" || (specific && signature.mime !== declared))
      throw new Error(MISMATCH);
    return { contentType: signature.mime };
  }
  if (specific && !isTextMedia(declared)) throw new Error(MISMATCH);
  const charset = textEncoding(body, mime);
  const actual = textMedia(decodeFetchedText(body, charset), declared);
  if (actual === "image/svg+xml") throw new Error("SVG is not a course source");
  return { contentType: actual, charset };
}

export async function checkedContentType(
  body: Buffer,
  contentType: string | undefined,
  maxBytes: number,
  signal: AbortSignal,
): Promise<string | null> {
  return (await inspectFetchedContent(body, contentType, maxBytes, signal)).contentType;
}
