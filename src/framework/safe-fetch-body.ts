import type { IncomingMessage } from "node:http";
import { SafeFetchRefused } from "../../contracts/web-address.ts";

function readBody(response: IncomingMessage, url: URL, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers["content-length"]);
  if (Number.isFinite(declared) && declared > maxBytes) {
    response.destroy();
    return Promise.reject(
      new SafeFetchRefused("too-large", `${url.href} declares ${declared} bytes`),
    );
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    response.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received > maxBytes) {
        response.destroy(
          new SafeFetchRefused("too-large", `${url.href} sent over ${maxBytes} bytes`),
        );
        return;
      }
      chunks.push(chunk);
    });
    response.on("error", reject);
    response.on("end", () => resolve(Buffer.concat(chunks)));
    response.on("close", () => {
      if (!response.complete)
        reject(new Error(`safeFetch: ${url.href} closed before the body ended`));
    });
  });
}

export async function readFetchedBody(
  response: IncomingMessage,
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
) {
  const encoding = response.headers["content-encoding"];
  if (encoding && encoding.trim().toLowerCase() !== "identity") {
    response.destroy();
    throw new SafeFetchRefused("content-encoding", url.host);
  }
  const body = await readBody(response, url, maxBytes);
  const { inspectFetchedContent } = await import("./safe-fetch-content.ts");
  const media = await inspectFetchedContent(
    body,
    response.headers["content-type"],
    maxBytes,
    signal,
  ).catch(() => {
    throw new SafeFetchRefused("invalid-content-type", url.host);
  });
  return { url: url.href, status: response.statusCode ?? 0, ...media, body };
}
